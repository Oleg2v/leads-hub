<?php
/**
 * Removes the plugin's settings, state and queue table when the plugin is deleted from WordPress.
 */

if (!defined('WP_UNINSTALL_PLUGIN')) {
	exit;
}

global $wpdb;
$wpdb->query("DROP TABLE IF EXISTS {$wpdb->prefix}klc_queue"); // phpcs:ignore WordPress.DB.DirectDatabaseQuery.SchemaChange
foreach (array('klc_settings', 'klc_state', 'klc_db_version', 'klc_flush_lock') as $klc_option) {
	delete_option($klc_option);
}
wp_clear_scheduled_hook('klc_flush_queue');
