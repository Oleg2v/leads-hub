<?php
/**
 * Settings screen (Settings → Koranga Leads) and admin-only REST routes for remote setup.
 */

if (!defined('ABSPATH')) {
	exit;
}

// ---------------------------------------------------------------------------
// Settings screen

add_action('admin_menu', function () {
	add_options_page('Koranga Leads', 'Koranga Leads', 'manage_options', 'koranga-leads', 'klc_render_settings');
});

add_filter('plugin_action_links_' . plugin_basename(KLC_FILE), function ($links) {
	array_unshift($links, '<a href="' . esc_url(admin_url('options-general.php?page=koranga-leads')) . '">הגדרות</a>');
	return $links;
});

add_action('admin_post_klc_save', function () {
	if (!current_user_can('manage_options')) {
		wp_die('אין הרשאה', 403);
	}
	check_admin_referer('klc_save');
	$in = array(
		'panel_url'      => isset($_POST['panel_url']) ? wp_unslash($_POST['panel_url']) : '',
		'track_whatsapp' => !empty($_POST['track_whatsapp']),
	);
	$key = isset($_POST['api_key']) ? trim(wp_unslash($_POST['api_key'])) : '';
	if ($key !== '') {
		$in['api_key'] = $key; // empty field keeps the saved key
	}
	klc_save_settings($in);
	$msg = 'saved';
	if (klc_configured()) {
		$msg = klc_ping()['ok'] ? 'saved_ok' : 'saved_fail';
	}
	wp_safe_redirect(add_query_arg('klc', $msg, admin_url('options-general.php?page=koranga-leads')));
	exit;
});

add_action('admin_post_klc_action', function () {
	if (!current_user_can('manage_options')) {
		wp_die('אין הרשאה', 403);
	}
	check_admin_referer('klc_action');
	$do  = isset($_POST['do']) ? sanitize_key($_POST['do']) : '';
	$msg = '';
	if ($do === 'ping') {
		$msg = klc_ping()['ok'] ? 'ping_ok' : 'ping_fail';
	} elseif ($do === 'flush') {
		$r   = klc_retry_all();
		$msg = 'flushed_' . (int) $r['sent'];
	} elseif ($do === 'test') {
		$msg = klc_send_test_lead() ? 'test_ok' : 'test_fail';
	} elseif ($do === 'cache') {
		klc_purge_page_cache();
		$msg = 'cache';
	}
	wp_safe_redirect(add_query_arg('klc', $msg, admin_url('options-general.php?page=koranga-leads')));
	exit;
});

/** A lead marked as test, sent from the admin (not through the site's forms). */
function klc_send_test_lead() {
	$payload = array(
		'event_id'     => klc_event_id('test'),
		'submitted_at' => gmdate('c'),
		'source'       => 'connector-test',
		'form'         => array('id' => 'klc-test', 'name' => 'בדיקת חיבור'),
		'fields'       => array(
			array('id' => 'name', 'label' => 'שם', 'type' => 'text', 'value' => 'בדיקת חיבור'),
			array('id' => 'message', 'label' => 'הודעה', 'type' => 'textarea', 'value' => 'פנייה לבדיקה מהגדרות התוסף. אפשר למחוק.'),
		),
		'page'         => array('url' => home_url('/'), 'title' => get_bloginfo('name')),
		'attribution'  => array('utm_source' => 'koranga_test'),
		'device'       => 'desktop',
		'test'         => true,
	);
	$res = klc_api_post('lead', $payload);
	klc_set_state($res['ok'] ? array('last_ok' => time()) : array('last_error' => $res['error'], 'last_error_at' => time()));
	return $res['ok'];
}

function klc_fmt_time($ts) {
	return $ts ? wp_date('d/m/Y H:i', (int) $ts) : '—';
}

function klc_render_settings() {
	if (!current_user_can('manage_options')) {
		return;
	}
	$s       = klc_settings();
	$st      = klc_state();
	$q       = klc_queue_counts();
	$notices = array(
		'saved'      => array('success', 'ההגדרות נשמרו.'),
		'saved_ok'   => array('success', 'ההגדרות נשמרו והחיבור ללוח הפניות תקין.'),
		'saved_fail' => array('error', 'ההגדרות נשמרו, אבל החיבור ללוח הפניות נכשל. בדקו את הכתובת והמפתח.'),
		'ping_ok'    => array('success', 'החיבור ללוח הפניות תקין.'),
		'ping_fail'  => array('error', 'החיבור ללוח הפניות נכשל.'),
		'test_ok'    => array('success', 'פנייה לבדיקה נשלחה ללוח הפניות (מסומנת כבדיקה).'),
		'test_fail'  => array('error', 'שליחת פנייה לבדיקה נכשלה.'),
		'cache'      => array('success', 'מטמון העמודים נוקה.'),
	);
	$code = isset($_GET['klc']) ? sanitize_key($_GET['klc']) : ''; // phpcs:ignore WordPress.Security.NonceVerification
	if (strpos($code, 'flushed_') === 0) {
		$notices[$code] = array('success', 'נשלחו מהתור: ' . (int) substr($code, 8) . '.');
	}
	$elementor = defined('ELEMENTOR_PRO_VERSION');
	$key_shown = $s['api_key'] ? substr($s['api_key'], 0, 8) . '…' . substr($s['api_key'], -4) : '';
	$from_cfg  = defined('KORANGA_LEADS_KEY') && KORANGA_LEADS_KEY;
	?>
	<div class="wrap" dir="rtl">
		<h1>Koranga Leads</h1>
		<p>מעביר פניות מטפסי Elementor ולחיצות וואטסאפ ללוח ניהול הפניות. הטפסים והמיילים הקיימים באתר ממשיכים לעבוד כרגיל.</p>
		<?php if ($code && isset($notices[$code])) : ?>
			<div class="notice notice-<?php echo esc_attr($notices[$code][0]); ?> is-dismissible"><p><?php echo esc_html($notices[$code][1]); ?></p></div>
		<?php endif; ?>
		<?php if (!$elementor) : ?>
			<div class="notice notice-warning"><p>Elementor Pro לא פעיל באתר: פניות מטפסים לא ייקלטו (לחיצות וואטסאפ כן).</p></div>
		<?php endif; ?>

		<form method="post" action="<?php echo esc_url(admin_url('admin-post.php')); ?>">
			<input type="hidden" name="action" value="klc_save">
			<?php wp_nonce_field('klc_save'); ?>
			<table class="form-table" role="presentation">
				<tr>
					<th scope="row"><label for="klc-url">כתובת לוח הפניות</label></th>
					<td><input id="klc-url" name="panel_url" type="url" class="regular-text" dir="ltr" value="<?php echo esc_attr($s['panel_url']); ?>" placeholder="https://..." <?php disabled(defined('KORANGA_LEADS_URL') && KORANGA_LEADS_URL); ?>></td>
				</tr>
				<tr>
					<th scope="row"><label for="klc-key">מפתח API</label></th>
					<td>
						<input id="klc-key" name="api_key" type="password" class="regular-text" dir="ltr" autocomplete="off" value="" placeholder="<?php echo esc_attr($key_shown ? $key_shown : 'klh_...'); ?>" <?php disabled($from_cfg); ?>>
						<p class="description"><?php echo $from_cfg ? 'המפתח מוגדר ב-wp-config.php.' : ($key_shown ? 'מפתח שמור. השאירו ריק כדי לא לשנות.' : 'המפתח מתקבל מהסוכנות.'); ?></p>
					</td>
				</tr>
				<tr>
					<th scope="row">לחיצות וואטסאפ</th>
					<td><label><input name="track_whatsapp" type="checkbox" value="1" <?php checked($s['track_whatsapp']); ?>> לספור לחיצות על קישורי וואטסאפ באתר</label></td>
				</tr>
			</table>
			<?php submit_button('שמירה'); ?>
		</form>

		<h2>מצב</h2>
		<table class="widefat striped" style="max-width:720px">
			<tbody>
				<tr><td>חיבור</td><td><?php echo klc_configured() ? ($st && !empty($st['client']['name']) ? 'מחובר ללקוח: ' . esc_html($st['client']['name']) : 'מוגדר') : 'לא מוגדר'; ?></td></tr>
				<tr><td>שליחה מוצלחת אחרונה</td><td><?php echo esc_html(klc_fmt_time(isset($st['last_ok']) ? $st['last_ok'] : 0)); ?></td></tr>
				<tr><td>שגיאה אחרונה</td><td dir="ltr" style="text-align:right"><?php echo !empty($st['last_error']) && (int) $st['last_error_at'] >= (int) (isset($st['last_ok']) ? $st['last_ok'] : 0) ? esc_html($st['last_error'] . ' · ' . klc_fmt_time($st['last_error_at'])) : '—'; ?></td></tr>
				<tr><td>ממתינים בתור לשליחה</td><td><?php echo (int) $q['pending']; ?> (מתוכם פניות: <?php echo (int) $q['pending_leads']; ?>)</td></tr>
				<tr><td>נכשלו סופית (30 יום אחרונים)</td><td><?php echo (int) $q['dead']; ?> (מתוכם פניות: <?php echo (int) $q['dead_leads']; ?>)</td></tr>
				<tr><td>Elementor Pro</td><td><?php echo $elementor ? esc_html(ELEMENTOR_PRO_VERSION) : 'לא פעיל'; ?></td></tr>
				<tr><td>גרסת התוסף</td><td><?php echo esc_html(KLC_VERSION); ?></td></tr>
			</tbody>
		</table>

		<p style="display:flex;gap:8px;flex-wrap:wrap;margin-top:16px">
			<?php
			$btn = function ($do, $label) {
				echo '<form method="post" action="' . esc_url(admin_url('admin-post.php')) . '" style="display:inline">';
				echo '<input type="hidden" name="action" value="klc_action"><input type="hidden" name="do" value="' . esc_attr($do) . '">';
				wp_nonce_field('klc_action');
				echo '<button class="button" type="submit">' . esc_html($label) . '</button></form>';
			};
			$btn('ping', 'בדיקת חיבור');
			$btn('flush', 'שליחת התור עכשיו');
			$btn('test', 'שליחת פנייה לבדיקה');
			$btn('cache', 'ניקוי מטמון עמודים');
			?>
		</p>
		<p class="description">פנייה לבדיקה מגיעה ללוח מסומנת כ"בדיקה" ושולחת מייל התראה עם הכיתוב [בדיקה]. היא לא עוברת דרך טפסי האתר.</p>
	</div>
	<?php
}

// ---------------------------------------------------------------------------
// REST (administrators only; Application Passwords work here)

add_action('rest_api_init', function () {
	$admin = function () {
		return current_user_can('manage_options');
	};
	register_rest_route('koranga-leads/v1', '/status', array(
		'methods'             => 'GET',
		'permission_callback' => $admin,
		'callback'            => function () {
			return rest_ensure_response(klc_status());
		},
	));
	register_rest_route('koranga-leads/v1', '/settings', array(
		'methods'             => 'POST',
		'permission_callback' => $admin,
		'callback'            => function (WP_REST_Request $req) {
			$in = array();
			foreach (array('panel_url', 'api_key', 'track_whatsapp') as $k) {
				if ($req->has_param($k)) {
					$in[$k] = $req->get_param($k);
				}
			}
			klc_save_settings($in);
			$ping = klc_configured() ? klc_ping() : null;
			return rest_ensure_response(array('ping' => $ping ? array('ok' => $ping['ok'], 'error' => $ping['error']) : null) + klc_status());
		},
	));
	register_rest_route('koranga-leads/v1', '/action', array(
		'methods'             => 'POST',
		'permission_callback' => $admin,
		'callback'            => function (WP_REST_Request $req) {
			$do = (string) $req->get_param('do');
			if ($do === 'ping') {
				$r = klc_ping();
				return rest_ensure_response(array('ok' => $r['ok'], 'error' => $r['error'], 'client' => isset($r['body']['client']) ? $r['body']['client'] : null));
			}
			if ($do === 'flush') {
				return rest_ensure_response(klc_retry_all());
			}
			if ($do === 'test') {
				return rest_ensure_response(array('ok' => klc_send_test_lead()));
			}
			if ($do === 'cache') {
				return rest_ensure_response(array('ok' => true, 'purged' => klc_purge_page_cache()));
			}
			return new WP_Error('klc_bad_action', 'unknown action', array('status' => 400));
		},
	));
});

function klc_status() {
	$s  = klc_settings();
	$st = klc_state();
	return array(
		'version'        => KLC_VERSION,
		'configured'     => klc_configured(),
		'panel_url'      => $s['panel_url'],
		'key_set'        => $s['api_key'] !== '',
		'key_hint'       => $s['api_key'] ? substr($s['api_key'], 0, 8) . '…' . substr($s['api_key'], -4) : '',
		'track_whatsapp' => $s['track_whatsapp'],
		'elementor_pro'  => defined('ELEMENTOR_PRO_VERSION') ? ELEMENTOR_PRO_VERSION : null,
		'queue'          => klc_queue_counts(),
		'state'          => $st,
		'cron_next'      => wp_next_scheduled(KLC_CRON_HOOK) ?: null,
	);
}
