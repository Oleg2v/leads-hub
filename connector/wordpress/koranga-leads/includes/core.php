<?php
/**
 * Settings, the delivery queue and the client for the panel API.
 *
 * Every lead and click is written to a local queue table first and only then sent to the panel,
 * so nothing is lost when the panel or the network is down: failed items are retried by WP-Cron
 * with back-off for up to 14 days. The panel de-duplicates by event_id, so a retry never doubles a lead.
 */

if (!defined('ABSPATH')) {
	exit;
}

const KLC_OPTION = 'klc_settings';
const KLC_STATE_OPTION = 'klc_state';
const KLC_CRON_HOOK = 'klc_flush_queue';
const KLC_MAX_AGE_DAYS = 14;    // stop retrying after this
const KLC_KEEP_DEAD_DAYS = 30;  // failed items stay visible in the admin this long
const KLC_QUEUE_CAP = 5000;     // safety valve: clicks are dropped past this, leads never are

// ---------------------------------------------------------------------------
// Settings

/** @return array{panel_url:string,api_key:string,track_whatsapp:bool} */
function klc_settings() {
	$s = get_option(KLC_OPTION, array());
	if (!is_array($s)) {
		$s = array();
	}
	$out = array(
		'panel_url'      => isset($s['panel_url']) ? (string) $s['panel_url'] : '',
		'api_key'        => isset($s['api_key']) ? (string) $s['api_key'] : '',
		'track_whatsapp' => !isset($s['track_whatsapp']) || !empty($s['track_whatsapp']),
	);
	// wp-config.php constants win, so the key can be kept out of the database
	if (defined('KORANGA_LEADS_URL') && KORANGA_LEADS_URL) {
		$out['panel_url'] = (string) KORANGA_LEADS_URL;
	}
	if (defined('KORANGA_LEADS_KEY') && KORANGA_LEADS_KEY) {
		$out['api_key'] = (string) KORANGA_LEADS_KEY;
	}
	return $out;
}

function klc_save_settings(array $in) {
	$cur = get_option(KLC_OPTION, array());
	if (!is_array($cur)) {
		$cur = array();
	}
	if (array_key_exists('panel_url', $in)) {
		$url = trim((string) $in['panel_url']);
		$url = $url === '' ? '' : esc_url_raw($url, array('https', 'http'));
		// plain http only for a panel on this machine (local testing)
		if ($url && strpos($url, 'http://') === 0 && !in_array(wp_parse_url($url, PHP_URL_HOST), array('127.0.0.1', 'localhost'), true)) {
			$url = '';
		}
		$cur['panel_url'] = $url ? untrailingslashit($url) : '';
	}
	if (array_key_exists('api_key', $in)) {
		$key = trim((string) $in['api_key']);
		if ($key === '' || preg_match('/^klh_[A-Za-z0-9_-]{20,80}$/', $key)) {
			$cur['api_key'] = $key;
		}
	}
	if (array_key_exists('track_whatsapp', $in)) {
		$cur['track_whatsapp'] = !empty($in['track_whatsapp']) && $in['track_whatsapp'] !== 'false' ? 1 : 0;
	}
	update_option(KLC_OPTION, $cur, true);
	// a fresh key or address may unblock waiting items: make them due now
	global $wpdb;
	$table = klc_table();
	$wpdb->query($wpdb->prepare("UPDATE {$table} SET next_try = %s WHERE state = 'pending'", klc_now_sql()));
	klc_schedule_soon(5);
}

function klc_configured() {
	$s = klc_settings();
	return $s['panel_url'] !== '' && $s['api_key'] !== '';
}

function klc_state() {
	$st = get_option(KLC_STATE_OPTION, array());
	return is_array($st) ? $st : array();
}

function klc_set_state(array $patch) {
	update_option(KLC_STATE_OPTION, array_merge(klc_state(), $patch), false);
}

// ---------------------------------------------------------------------------
// Install

function klc_table() {
	global $wpdb;
	return $wpdb->prefix . 'klc_queue';
}

function klc_install() {
	global $wpdb;
	require_once ABSPATH . 'wp-admin/includes/upgrade.php';
	$table   = klc_table();
	$charset = $wpdb->get_charset_collate();
	dbDelta("CREATE TABLE {$table} (
  id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
  kind varchar(10) NOT NULL,
  event_id varchar(80) NOT NULL,
  payload longtext NOT NULL,
  state varchar(10) NOT NULL DEFAULT 'pending',
  attempts smallint(5) unsigned NOT NULL DEFAULT 0,
  next_try datetime NOT NULL,
  created_at datetime NOT NULL,
  last_error varchar(255) DEFAULT NULL,
  PRIMARY KEY  (id),
  UNIQUE KEY event_id (event_id),
  KEY state_next (state,next_try)
) {$charset};");
	update_option('klc_db_version', KLC_DB_VERSION, true);
}

function klc_activate() {
	klc_install();
	if (!wp_next_scheduled(KLC_CRON_HOOK)) {
		wp_schedule_event(time() + 300, 'hourly', KLC_CRON_HOOK);
	}
	// cached pages would not load the attribution / click script until the cache is cleared
	klc_purge_page_cache();
}

function klc_deactivate() {
	wp_clear_scheduled_hook(KLC_CRON_HOOK);
}

add_action('plugins_loaded', function () {
	if (get_option('klc_db_version') !== KLC_DB_VERSION) {
		klc_install();
	}
});

add_action('init', function () {
	if (!wp_next_scheduled(KLC_CRON_HOOK)) {
		wp_schedule_event(time() + 300, 'hourly', KLC_CRON_HOOK);
	}
});

add_action(KLC_CRON_HOOK, 'klc_cron_run');

function klc_cron_run() {
	klc_flush_due(50);
	global $wpdb;
	$table = klc_table();
	$wpdb->query($wpdb->prepare("DELETE FROM {$table} WHERE state = 'dead' AND created_at < %s", gmdate('Y-m-d H:i:s', time() - KLC_KEEP_DEAD_DAYS * DAY_IN_SECONDS)));
}

function klc_schedule_soon($seconds) {
	// WordPress ignores a duplicate single event for the same hook within ten minutes
	wp_schedule_single_event(time() + max(1, (int) $seconds), KLC_CRON_HOOK);
}

/** Clear full-page caches so pages include the plugin's script (best effort, for common cache plugins). */
function klc_purge_page_cache() {
	$done = array();
	try {
		if (has_action('wpfc_clear_all_cache')) {
			do_action('wpfc_clear_all_cache', true);
			$done[] = 'wp-fastest-cache';
		} elseif (isset($GLOBALS['wp_fastest_cache']) && is_object($GLOBALS['wp_fastest_cache']) && method_exists($GLOBALS['wp_fastest_cache'], 'deleteCache')) {
			$GLOBALS['wp_fastest_cache']->deleteCache(true);
			$done[] = 'wp-fastest-cache';
		}
		if (function_exists('rocket_clean_domain')) {
			rocket_clean_domain();
			$done[] = 'wp-rocket';
		}
		if (has_action('litespeed_purge_all')) {
			do_action('litespeed_purge_all');
			$done[] = 'litespeed';
		}
		if (function_exists('w3tc_flush_all')) {
			w3tc_flush_all();
			$done[] = 'w3-total-cache';
		}
		if (function_exists('wp_cache_clear_cache')) {
			wp_cache_clear_cache();
			$done[] = 'wp-super-cache';
		}
		if (class_exists('autoptimizeCache') && method_exists('autoptimizeCache', 'clearall')) {
			autoptimizeCache::clearall();
			$done[] = 'autoptimize';
		}
	} catch (\Throwable $e) {
		klc_log('cache purge: ' . $e->getMessage());
	}
	klc_set_state(array('cache_purged_at' => time(), 'cache_purged' => $done));
	return $done;
}

// ---------------------------------------------------------------------------
// Queue

function klc_now_sql($offset = 0) {
	return gmdate('Y-m-d H:i:s', time() + (int) $offset);
}

/**
 * Store an event for delivery. Returns the queue row id, or 0 if it could not be stored
 * (then the event is sent straight away so it is still not lost).
 */
function klc_enqueue($kind, $event_id, array $payload) {
	global $wpdb;
	$table = klc_table();
	if ($kind === 'click') {
		$pending = (int) $wpdb->get_var("SELECT COUNT(*) FROM {$table} WHERE state = 'pending'");
		if ($pending >= KLC_QUEUE_CAP) {
			return 0;
		}
	}
	$now = klc_now_sql();
	$ok  = $wpdb->query($wpdb->prepare(
		"INSERT IGNORE INTO {$table} (kind, event_id, payload, state, attempts, next_try, created_at) VALUES (%s, %s, %s, 'pending', 0, %s, %s)",
		$kind,
		$event_id,
		wp_json_encode($payload),
		$now,
		$now
	));
	if ($ok === 0) {
		return 0; // same event_id already queued (a repeated beacon)
	}
	if ($ok) {
		$id = (int) $wpdb->insert_id;
		klc_send_after_response($id);
		return $id;
	}
	// table missing or the database refused the row: try once directly, keep a copy in the log
	klc_log('queue insert failed: ' . $wpdb->last_error);
	$res = klc_api_post($kind === 'lead' ? 'lead' : 'click', $payload);
	if (!$res['ok']) {
		klc_log('direct send failed (' . $res['error'] . '); event ' . $event_id . ' ' . wp_json_encode($payload));
	}
	return 0;
}

/** Send the given rows at the end of this request, after the visitor already got the response. */
function klc_send_after_response($id) {
	static $ids = null;
	if ($ids === null) {
		$ids = array();
		add_action('shutdown', function () use (&$ids) {
			klc_finish_response();
			foreach ($ids as $row_id) {
				klc_deliver_row($row_id);
			}
		}, 1000);
	}
	$ids[] = (int) $id;
}

/** Hand the response to the visitor before talking to the panel (AJAX requests only). */
function klc_finish_response() {
	if (!(function_exists('wp_doing_ajax') && wp_doing_ajax())) {
		return;
	}
	ignore_user_abort(true);
	if (function_exists('fastcgi_finish_request')) {
		while (ob_get_level() > 0) {
			@ob_end_flush();
		}
		fastcgi_finish_request();
	} elseif (function_exists('litespeed_finish_request')) {
		while (ob_get_level() > 0) {
			@ob_end_flush();
		}
		litespeed_finish_request();
	}
}

function klc_get_row($id) {
	global $wpdb;
	$table = klc_table();
	return $wpdb->get_row($wpdb->prepare("SELECT * FROM {$table} WHERE id = %d", $id), ARRAY_A);
}

/** Back-off after N failed attempts. */
function klc_backoff($attempts) {
	$steps = array(60, 300, 900, 3600, 3 * 3600, 6 * 3600, 12 * 3600);
	return $attempts <= count($steps) ? $steps[$attempts - 1] : DAY_IN_SECONDS;
}

/** Try one queued row. Returns true when delivered. */
function klc_deliver_row($id) {
	global $wpdb;
	$table = klc_table();
	$row   = klc_get_row($id);
	if (!$row || $row['state'] !== 'pending') {
		return false;
	}
	$payload = json_decode($row['payload'], true);
	if (!is_array($payload)) {
		$wpdb->update($table, array('state' => 'dead', 'last_error' => 'bad payload'), array('id' => $row['id']));
		return false;
	}
	$res = klc_api_post($row['kind'] === 'lead' ? 'lead' : 'click', $payload);
	if ($res['ok']) {
		$wpdb->delete($table, array('id' => $row['id']), array('%d'));
		klc_set_state(array('last_ok' => time()));
		return true;
	}
	$attempts = (int) $row['attempts'] + 1;
	$too_old  = strtotime($row['created_at'] . ' UTC') < time() - KLC_MAX_AGE_DAYS * DAY_IN_SECONDS;
	$dead     = !$res['retry'] || $too_old;
	$wpdb->update(
		$table,
		array(
			'attempts'   => $attempts,
			'state'      => $dead ? 'dead' : 'pending',
			'next_try'   => klc_now_sql(klc_backoff($attempts)),
			'last_error' => substr($res['error'], 0, 250),
		),
		array('id' => $row['id']),
		array('%d', '%s', '%s', '%s'),
		array('%d')
	);
	klc_set_state(array('last_error' => $res['error'], 'last_error_at' => time()));
	if (!$dead) {
		klc_schedule_soon(klc_backoff($attempts));
	}
	return false;
}

/** Deliver everything that is due. */
function klc_flush_due($limit = 50) {
	global $wpdb;
	$table = klc_table();
	// one runner at a time (add_option is an atomic insert)
	$lock = get_option('klc_flush_lock');
	if ($lock && (int) $lock > time() - 300) {
		return array('sent' => 0, 'failed' => 0, 'locked' => true);
	}
	delete_option('klc_flush_lock');
	if (!add_option('klc_flush_lock', time(), '', 'no')) {
		return array('sent' => 0, 'failed' => 0, 'locked' => true);
	}
	$sent = 0;
	$failed = 0;
	try {
		$ids = $wpdb->get_col($wpdb->prepare("SELECT id FROM {$table} WHERE state = 'pending' AND next_try <= %s ORDER BY id LIMIT %d", klc_now_sql(), (int) $limit));
		foreach ($ids as $id) {
			if (klc_deliver_row((int) $id)) {
				$sent++;
			} else {
				$failed++;
				if ($failed >= 3 && $sent === 0) {
					break; // panel unreachable: do not hammer it, cron will come back
				}
			}
		}
	} finally {
		delete_option('klc_flush_lock');
	}
	return array('sent' => $sent, 'failed' => $failed, 'locked' => false);
}

/** Retry everything now, regardless of back-off (admin action). */
function klc_retry_all() {
	global $wpdb;
	$table = klc_table();
	$wpdb->query($wpdb->prepare("UPDATE {$table} SET next_try = %s WHERE state = 'pending'", klc_now_sql()));
	return klc_flush_due(200);
}

function klc_queue_counts() {
	global $wpdb;
	$table = klc_table();
	$rows  = $wpdb->get_results("SELECT state, kind, COUNT(*) AS n FROM {$table} GROUP BY state, kind", ARRAY_A);
	$out   = array('pending' => 0, 'dead' => 0, 'pending_leads' => 0, 'dead_leads' => 0);
	foreach ((array) $rows as $r) {
		$n = (int) $r['n'];
		if ($r['state'] === 'pending') {
			$out['pending'] += $n;
			if ($r['kind'] === 'lead') {
				$out['pending_leads'] += $n;
			}
		} elseif ($r['state'] === 'dead') {
			$out['dead'] += $n;
			if ($r['kind'] === 'lead') {
				$out['dead_leads'] += $n;
			}
		}
	}
	return $out;
}

// ---------------------------------------------------------------------------
// Panel API

/**
 * @return array{ok:bool,retry:bool,error:string,status:int,body:array}
 */
function klc_api_request($method, $route, $payload = null, $timeout = 8) {
	$s = klc_settings();
	if (!klc_configured()) {
		return array('ok' => false, 'retry' => true, 'error' => 'not_configured', 'status' => 0, 'body' => array());
	}
	$args = array(
		'method'      => $method,
		'timeout'     => $timeout,
		'redirection' => 0,
		'headers'     => array(
			'Authorization' => 'Bearer ' . $s['api_key'],
			'Content-Type'  => 'application/json',
			'Accept'        => 'application/json',
			'User-Agent'    => 'KorangaLeads/' . KLC_VERSION . ' (WordPress)',
		),
	);
	if ($payload !== null) {
		$args['body'] = wp_json_encode($payload);
	}
	$res = wp_remote_request($s['panel_url'] . '/api/v1/' . $route, $args);
	if (is_wp_error($res)) {
		return array('ok' => false, 'retry' => true, 'error' => 'network: ' . $res->get_error_message(), 'status' => 0, 'body' => array());
	}
	$code = (int) wp_remote_retrieve_response_code($res);
	$body = json_decode((string) wp_remote_retrieve_body($res), true);
	$body = is_array($body) ? $body : array();
	if ($code >= 200 && $code < 300 && !empty($body['ok'])) {
		return array('ok' => true, 'retry' => false, 'error' => '', 'status' => $code, 'body' => $body);
	}
	$err = 'HTTP ' . $code . (isset($body['error']) ? ' ' . $body['error'] : '');
	// 400/404/405/413/422: the panel will never accept this payload; everything else may pass later
	$retry = !in_array($code, array(400, 404, 405, 413, 422), true);
	return array('ok' => false, 'retry' => $retry, 'error' => $err, 'status' => $code, 'body' => $body);
}

function klc_api_post($route, array $payload) {
	return klc_api_request('POST', $route, $payload);
}

function klc_ping() {
	$res = klc_api_request('GET', 'ping', null, 10);
	klc_set_state($res['ok'] ? array('last_ping_ok' => time(), 'client' => isset($res['body']['client']) ? $res['body']['client'] : null) : array('last_error' => $res['error'], 'last_error_at' => time()));
	return $res;
}

// ---------------------------------------------------------------------------
// Request helpers

function klc_log($msg) {
	if (defined('WP_DEBUG') && WP_DEBUG) {
		error_log('[koranga-leads] ' . $msg); // phpcs:ignore WordPress.PHP.DevelopmentFunctions
	}
}

function klc_event_id($prefix) {
	return $prefix . '-' . str_replace('-', '', wp_generate_uuid4());
}

/** mobile | tablet | desktop, from the script's cookie or else the user agent. */
function klc_device() {
	if (isset($_COOKIE['klc_dev']) && in_array($_COOKIE['klc_dev'], array('mobile', 'tablet', 'desktop'), true)) {
		return $_COOKIE['klc_dev'];
	}
	$ua = isset($_SERVER['HTTP_USER_AGENT']) ? (string) $_SERVER['HTTP_USER_AGENT'] : '';
	if ($ua === '') {
		return null;
	}
	if (preg_match('/iPad|Tablet|PlayBook|Silk|Kindle|Android(?!.*Mobile)/i', $ua)) {
		return 'tablet';
	}
	if (preg_match('/Mobi|iPhone|iPod|Android|BlackBerry|IEMobile|Opera Mini/i', $ua)) {
		return 'mobile';
	}
	return 'desktop';
}

/** First-party attribution saved by the site script (UTM, gclid, first landing page, external referrer). */
function klc_attribution() {
	$out = array();
	if (empty($_COOKIE['klc_attr'])) {
		return $out;
	}
	$raw = json_decode(wp_unslash((string) $_COOKIE['klc_attr']), true);
	if (!is_array($raw)) {
		return $out;
	}
	foreach (array('utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid') as $k) {
		if (isset($raw[$k]) && is_scalar($raw[$k]) && $raw[$k] !== '') {
			$out[$k] = sanitize_text_field(substr((string) $raw[$k], 0, 200));
		}
	}
	foreach (array('landing_page' => 1000, 'referrer' => 500) as $k => $max) {
		if (!empty($raw[$k]) && is_string($raw[$k])) {
			$url = esc_url_raw(substr($raw[$k], 0, $max), array('http', 'https'));
			if ($url) {
				$out[$k] = $url;
			}
		}
	}
	return $out;
}

/** Test traffic: ?klc_test=1 on the page, or the cookie the script sets from it. */
function klc_is_test($page_url = '') {
	if (!empty($_COOKIE['klc_test'])) {
		return true;
	}
	return $page_url !== '' && (bool) preg_match('/[?&]klc_test=1(&|#|$)/', $page_url);
}

function klc_client_ip_hash() {
	$ip = isset($_SERVER['REMOTE_ADDR']) ? (string) $_SERVER['REMOTE_ADDR'] : '';
	return substr(hash_hmac('sha256', $ip, wp_salt('nonce')), 0, 20);
}
