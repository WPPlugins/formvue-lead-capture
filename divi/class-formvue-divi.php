<?php
/**
 * Divi 5 integration bootstrap. Registers the four FormVue modules with the
 * Divi 5 module library and enqueues the Visual Builder bundle. All hooks are
 * Divi-owned, so nothing here runs unless Divi 5 is active.
 */

if (!defined('ABSPATH')) {
    exit;
}

// Register one module per mode with Divi's dependency tree. The hook only
// fires on Divi 5, so the module class (which references Divi 5 interfaces)
// is required lazily inside the callback.
add_action('divi_module_library_modules_dependency_tree', function ($dependency_tree) {
    require_once FVLC_PLUGIN_DIR . 'divi/class-formvue-divi-module.php';

    foreach (['inline', 'modal', 'contact', 'content'] as $mode) {
        $dependency_tree->add_dependency(new FVLC_Divi_Module($mode));
    }
});

// Enqueue the Visual Builder bundle inside the builder app window. The bundle
// registers the modules' edit components and loads the per-mode SDK bundles on
// demand (deriving the SDK base URL from its own script src).
add_action('divi_visual_builder_assets_before_enqueue_scripts', function () {
    if (!function_exists('et_builder_d5_enabled') || !et_builder_d5_enabled()) {
        return;
    }
    if (!function_exists('et_core_is_fb_enabled') || !et_core_is_fb_enabled()) {
        return;
    }

    \ET\Builder\VisualBuilder\Assets\PackageBuildManager::register_package_build([
        'name'    => 'fvlc-divi-vb',
        'version' => FVLC_VERSION,
        'script'  => [
            'src'                => FVLC_PLUGIN_URL . 'build/divi/formvue-divi-vb.js',
            'deps'               => [
                'divi-module-library',
                'divi-vendor-wp-hooks',
            ],
            'enqueue_top_window' => false,
            'enqueue_app_window' => true,
        ],
    ]);
});
