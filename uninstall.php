<?php
/**
 * Uninstall cleanup for FormVue — Lead Capture.
 *
 * Runs when the user deletes the plugin from the WordPress admin. Removes the
 * single option the plugin stores. No custom tables or post meta are created.
 */

// Exit if not called by WordPress during uninstall.
if (!defined('WP_UNINSTALL_PLUGIN')) {
    exit;
}

delete_option('fvlc_settings');

// Multisite: remove the option from every site.
if (is_multisite()) {
    $fvlc_site_ids = get_sites(['fields' => 'ids']);
    foreach ($fvlc_site_ids as $fvlc_site_id) {
        switch_to_blog($fvlc_site_id);
        delete_option('fvlc_settings');
        restore_current_blog();
    }
}
