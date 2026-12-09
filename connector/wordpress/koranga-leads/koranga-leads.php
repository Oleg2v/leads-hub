<?php
/**
 * Plugin Name:       Koranga Leads Connector
 * Plugin URI:        https://koranga.co.il/
 * Description:       מעביר פניות מטפסי Elementor Pro ולחיצות על קישורי וואטסאפ ללוח ניהול הפניות של Koranga, כולל עמוד, UTM, gclid ומכשיר. לא משנה את הטפסים או את עיצוב האתר.
 * Version:           1.0.0
 * Requires at least: 5.8
 * Requires PHP:      7.4
 * Author:            Koranga
 * Author URI:        https://koranga.co.il/
 * License:           GPLv2 or later
 * Text Domain:       koranga-leads
 */

if (!defined('ABSPATH')) {
	exit;
}

define('KLC_VERSION', '1.0.0');
define('KLC_DB_VERSION', '1');
define('KLC_FILE', __FILE__);
define('KLC_DIR', plugin_dir_path(__FILE__));
define('KLC_URL', plugin_dir_url(__FILE__));

require_once KLC_DIR . 'includes/core.php';
require_once KLC_DIR . 'includes/capture.php';
require_once KLC_DIR . 'includes/admin.php';

register_activation_hook(__FILE__, 'klc_activate');
register_deactivation_hook(__FILE__, 'klc_deactivate');
