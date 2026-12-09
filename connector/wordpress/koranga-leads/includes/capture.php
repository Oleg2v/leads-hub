<?php
/**
 * What the plugin captures on the site:
 *  - every successful Elementor Pro form submission (hook runs after Elementor's own actions, read-only);
 *  - clicks on WhatsApp links (wa.me / api.whatsapp.com / web.whatsapp.com / whatsapp://), via a small script.
 * The script also remembers first-party attribution (UTM, gclid, first landing page, external referrer)
 * in a cookie so a lead made a few pages later still carries its campaign.
 */

if (!defined('ABSPATH')) {
	exit;
}

const KLC_SKIP_TYPES = array('password', 'honeypot', 'recaptcha', 'recaptcha_v3', 'html', 'step', 'submit');
const KLC_WA_RE = '#^(?:https?://(?:wa\.me|(?:api|web)\.whatsapp\.com)/|whatsapp://)#i';

// ---------------------------------------------------------------------------
// Elementor Pro forms

add_action('elementor_pro/forms/new_record', 'klc_on_elementor_record', 99, 2);

/**
 * @param \ElementorPro\Modules\Forms\Classes\Form_Record $record
 */
function klc_on_elementor_record($record, $handler = null) {
	try {
		$payload = klc_lead_from_record($record);
		if ($payload) {
			klc_enqueue('lead', $payload['event_id'], $payload);
		}
	} catch (\Throwable $e) {
		// never let the connector break the visitor's submission
		klc_log('elementor hook: ' . $e->getMessage());
	}
}

function klc_lead_from_record($record) {
	if (!is_object($record) || !method_exists($record, 'get')) {
		return null;
	}
	$settings = (array) $record->get('form_settings');
	$fields   = array();
	foreach ((array) $record->get('fields') as $key => $f) {
		if (!is_array($f)) {
			continue;
		}
		$type = isset($f['type']) ? strtolower((string) $f['type']) : 'text';
		if (in_array($type, KLC_SKIP_TYPES, true)) {
			continue;
		}
		$value = isset($f['value']) ? $f['value'] : '';
		if (is_array($value)) {
			$value = implode(', ', array_map('strval', $value));
		}
		$label    = isset($f['title']) ? wp_strip_all_tags((string) $f['title']) : '';
		$fields[] = array(
			'id'    => isset($f['id']) ? (string) $f['id'] : (string) $key,
			'label' => $label,
			'type'  => $type,
			'value' => (string) $value,
		);
	}
	if (!$fields) {
		return null;
	}

	// Elementor posts the page address and title with every submission
	$page_url   = isset($_POST['referrer']) ? esc_url_raw(wp_unslash($_POST['referrer'])) : ''; // phpcs:ignore WordPress.Security.NonceVerification
	$page_title = isset($_POST['referer_title']) ? sanitize_text_field(wp_unslash($_POST['referer_title'])) : ''; // phpcs:ignore WordPress.Security.NonceVerification
	if ($page_url === '') {
		$meta = (array) $record->get('meta');
		if (!empty($meta['page_url']['value'])) {
			$page_url = esc_url_raw($meta['page_url']['value']);
		} elseif (wp_get_referer()) {
			$page_url = esc_url_raw(wp_get_referer());
		}
	}
	if ($page_title === '' && !empty($_POST['queried_id'])) { // phpcs:ignore WordPress.Security.NonceVerification
		$page_title = get_the_title((int) $_POST['queried_id']); // phpcs:ignore WordPress.Security.NonceVerification
	}

	$form_id = '';
	if (!empty($settings['form_id'])) {
		$form_id = (string) $settings['form_id'];
	} elseif (!empty($settings['id'])) {
		$form_id = (string) $settings['id'];
	} elseif (!empty($_POST['form_id'])) { // phpcs:ignore WordPress.Security.NonceVerification
		$form_id = sanitize_text_field(wp_unslash($_POST['form_id'])); // phpcs:ignore WordPress.Security.NonceVerification
	}

	return array(
		'event_id'      => klc_event_id('el'),
		'submitted_at'  => gmdate('c'),
		'source'        => 'elementor',
		'form'          => array(
			'id'      => $form_id,
			'name'    => isset($settings['form_name']) ? (string) $settings['form_name'] : '',
			'post_id' => isset($_POST['post_id']) ? (int) $_POST['post_id'] : null, // phpcs:ignore WordPress.Security.NonceVerification
		),
		'fields'        => $fields,
		'page'          => array('url' => $page_url, 'title' => $page_title),
		'attribution'   => klc_attribution(),
		'device'        => klc_device(),
		'test'          => klc_is_test($page_url),
		'site_notified' => klc_site_notified($settings),
	);
}

/**
 * The addresses this form's own Elementor e-mail actions already notified,
 * so the panel does not send the same people a second e-mail.
 */
function klc_site_notified(array $settings) {
	$actions = isset($settings['submit_actions']) ? (array) $settings['submit_actions'] : array();
	$keys    = array();
	if (in_array('email', $actions, true)) {
		$keys = array_merge($keys, array('email_to', 'email_to_cc', 'email_to_bcc'));
	}
	if (in_array('email2', $actions, true)) {
		$keys = array_merge($keys, array('email_to_2', 'email_to_cc_2', 'email_to_bcc_2'));
	}
	$out = array();
	foreach ($keys as $k) {
		if (empty($settings[$k]) || !is_string($settings[$k])) {
			continue;
		}
		foreach (preg_split('/[\s,;]+/', $settings[$k]) as $addr) {
			$addr = strtolower(trim($addr));
			if ($addr !== '' && is_email($addr)) {
				$out[$addr] = true;
			}
		}
	}
	return array_keys($out);
}

// ---------------------------------------------------------------------------
// WhatsApp clicks (sent by the site script with sendBeacon)

add_action('wp_ajax_klc_click', 'klc_ajax_click');
add_action('wp_ajax_nopriv_klc_click', 'klc_ajax_click');

function klc_ajax_click() {
	// phpcs:disable WordPress.Security.NonceVerification -- public beacon; cached pages cannot carry a nonce
	try {
		$s = klc_settings();
		if (!$s['track_whatsapp']) {
			wp_send_json(array('ok' => false, 'error' => 'disabled'), 200);
		}
		$link     = isset($_POST['link']) ? trim(wp_unslash((string) $_POST['link'])) : '';
		$event_id = isset($_POST['event_id']) ? (string) wp_unslash($_POST['event_id']) : '';
		if (!preg_match(KLC_WA_RE, $link) || !preg_match('/^[A-Za-z0-9._:-]{8,80}$/', $event_id)) {
			wp_send_json(array('ok' => false, 'error' => 'invalid'), 400);
		}
		// at most 30 clicks per visitor IP per 10 minutes
		$rl_key = 'klc_rl_' . klc_client_ip_hash();
		$hits   = (int) get_transient($rl_key);
		if ($hits >= 30) {
			wp_send_json(array('ok' => false, 'error' => 'rate_limited'), 429);
		}
		set_transient($rl_key, $hits + 1, 10 * MINUTE_IN_SECONDS);

		$page_url = isset($_POST['page_url']) ? esc_url_raw(wp_unslash($_POST['page_url'])) : '';
		$clicked  = isset($_POST['clicked_at']) ? sanitize_text_field(wp_unslash($_POST['clicked_at'])) : '';
		$payload  = array(
			'event_id'    => $event_id,
			'clicked_at'  => $clicked && strtotime($clicked) ? gmdate('c', strtotime($clicked)) : gmdate('c'),
			'kind'        => 'whatsapp',
			'link'        => substr(esc_url_raw($link, array('http', 'https', 'whatsapp')), 0, 500),
			'page'        => array(
				'url'   => $page_url,
				'title' => isset($_POST['page_title']) ? sanitize_text_field(wp_unslash($_POST['page_title'])) : '',
			),
			'attribution' => klc_attribution(),
			'device'      => klc_device(),
			'test'        => klc_is_test($page_url),
		);
		klc_enqueue('click', $event_id, $payload);
		wp_send_json(array('ok' => true), 200);
	} catch (\Throwable $e) {
		klc_log('click: ' . $e->getMessage());
		wp_send_json(array('ok' => false), 200);
	}
	// phpcs:enable
}

// ---------------------------------------------------------------------------
// Site script

add_action('wp_enqueue_scripts', function () {
	if (is_admin() || is_feed() || (function_exists('wp_is_json_request') && wp_is_json_request())) {
		return;
	}
	$s = klc_settings();
	wp_register_script('koranga-leads', KLC_URL . 'assets/klc.js', array(), KLC_VERSION, array('in_footer' => true, 'strategy' => 'defer'));
	wp_add_inline_script(
		'koranga-leads',
		'window.klcConfig=' . wp_json_encode(array(
			'ajax' => wp_make_link_relative(admin_url('admin-ajax.php')),
			'wa'   => $s['track_whatsapp'] ? 1 : 0,
		)) . ';',
		'before'
	);
	wp_enqueue_script('koranga-leads');
});
