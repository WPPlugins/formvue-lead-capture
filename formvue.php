<?php
/**
 * Plugin Name: FormVue — Lead Capture
 * Description: Add FormVue lead capture widgets (inline button, modal, contact, content) to your website. Works with Gutenberg, Elementor, Divi, and all page builders.
 * Version: 2.5.0
 * Author: FormVue
 * Author URI: https://formvue.com
 * License: GPLv2 or later
 * License URI: https://www.gnu.org/licenses/gpl-2.0.html
 * Requires PHP: 7.4
 * Requires at least: 5.8
 * Text Domain: formvue-lead-capture
 */

if (!defined('ABSPATH')) {
    exit;
}

define('FVLC_VERSION', '2.5.0');
define('FVLC_PLUGIN_DIR', plugin_dir_path(__FILE__));
define('FVLC_PLUGIN_URL', plugin_dir_url(__FILE__));
// Base URL for the bundled per-mode SDK scripts (formvue-{inline,modal,contact,content}.js),
// shipped inside the plugin under build/sdk/ — no external CDN is loaded.
define('FVLC_SDK_URL', FVLC_PLUGIN_URL . 'build/sdk');

// Core includes
require_once FVLC_PLUGIN_DIR . 'includes/class-formvue-assets.php';
require_once FVLC_PLUGIN_DIR . 'includes/class-formvue-settings.php';
require_once FVLC_PLUGIN_DIR . 'includes/class-formvue-shortcode.php';
require_once FVLC_PLUGIN_DIR . 'includes/class-formvue-nav-menu.php';
require_once FVLC_PLUGIN_DIR . 'includes/class-formvue-onboarding.php';

// Activation / deactivation: drive the post-activation welcome prompt.
register_activation_hook(__FILE__, ['FVLC_Onboarding', 'on_activate']);
register_deactivation_hook(__FILE__, ['FVLC_Onboarding', 'on_deactivate']);

// Initialize
add_action('init', function () {
    FVLC_Assets::init();
    FVLC_Shortcode::init();
    FVLC_Settings::init();
    FVLC_Nav_Menu::init();
    FVLC_Onboarding::init();

    // Register the four Gutenberg blocks — one per mode — each with its own
    // server-side render callback.
    if (function_exists('register_block_type')) {
        $block_callbacks = [
            'inline'  => [FVLC_Shortcode::class, 'render_inline_block'],
            'modal'   => [FVLC_Shortcode::class, 'render_modal_block'],
            'contact' => [FVLC_Shortcode::class, 'render_contact_block'],
            'content' => [FVLC_Shortcode::class, 'render_content_block'],
        ];
        foreach ($block_callbacks as $block => $callback) {
            register_block_type(FVLC_PLUGIN_DIR . 'build/blocks/' . $block, [
                'render_callback' => $callback,
            ]);
        }
    }
});

// Load all SDK bundles in the Elementor preview iframe so any mode renders correctly
add_action('elementor/preview/enqueue_scripts', function () {
    FVLC_Assets::register_scripts();
    FVLC_Assets::enqueue_all();
});

// Elementor integration — register one widget per mode.
add_action('elementor/widgets/register', function ($widgets_manager) {
    require_once FVLC_PLUGIN_DIR . 'elementor/class-formvue-elementor-base.php';
    require_once FVLC_PLUGIN_DIR . 'elementor/class-formvue-elementor-inline.php';
    require_once FVLC_PLUGIN_DIR . 'elementor/class-formvue-elementor-modal.php';
    require_once FVLC_PLUGIN_DIR . 'elementor/class-formvue-elementor-contact.php';
    require_once FVLC_PLUGIN_DIR . 'elementor/class-formvue-elementor-content.php';
    $widgets_manager->register(new FVLC_Elementor_Inline());
    $widgets_manager->register(new FVLC_Elementor_Modal());
    $widgets_manager->register(new FVLC_Elementor_Contact());
    $widgets_manager->register(new FVLC_Elementor_Content());
});

// Divi 5 integration — registers one native module per mode. All hooks inside
// are Divi-owned, so this is inert without Divi 5.
require_once FVLC_PLUGIN_DIR . 'divi/class-formvue-divi.php';

// Pass global settings + the bundled SDK base URL to the block/Elementor editors
add_action('enqueue_block_editor_assets', function () {
    $settings = FVLC_Settings::get_settings();
    wp_add_inline_script(
        'wp-blocks',
        'window.fvlcDefaults = ' . wp_json_encode($settings) . ';'
            . 'window.fvlcSdkBase = ' . wp_json_encode(FVLC_SDK_URL) . ';',
        'before'
    );
});

// Settings link on plugins page
add_filter('plugin_action_links_' . plugin_basename(__FILE__), function ($links) {
    $settings_link = '<a href="' . esc_url(admin_url('options-general.php?page=fvlc')) . '">'
        . esc_html__('Settings', 'formvue-lead-capture') . '</a>';
    array_unshift($links, $settings_link);
    return $links;
});
