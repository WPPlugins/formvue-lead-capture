<?php
/**
 * Handles SDK script registration and conditional loading.
 *
 * The SDK ships as four self-contained scripts — one per mode — bundled inside
 * the plugin under build/sdk/ (no external CDN). Each bundle exposes its own
 * window global and init method:
 *
 *   inline  → formvue-inline.js  → window.FormVueInline.button(target, options)
 *   modal   → formvue-modal.js   → window.FormVueModal.button(target, options)
 *   contact → formvue-contact.js → window.FormVueContact.render(target, options)
 *   content → formvue-content.js → window.FormVueContent.render(target, options)
 *
 * Bundles are only enqueued on pages that actually use the shortcode/block/widget.
 */

if (!defined('ABSPATH')) {
    exit;
}

class FVLC_Assets
{
    /**
     * Mode → bundle file, window global, and init method.
     */
    public const MODES = [
        'inline'  => ['bundle' => 'formvue-inline.js',  'global' => 'FormVueInline',  'method' => 'button'],
        'modal'   => ['bundle' => 'formvue-modal.js',   'global' => 'FormVueModal',   'method' => 'button'],
        'contact' => ['bundle' => 'formvue-contact.js', 'global' => 'FormVueContact', 'method' => 'render'],
        'content' => ['bundle' => 'formvue-content.js', 'global' => 'FormVueContent', 'method' => 'render'],
    ];

    public static function init(): void
    {
        add_action('wp_enqueue_scripts', [self::class, 'register_scripts']);
    }

    /**
     * Normalize an arbitrary mode value to a supported mode.
     */
    public static function normalize_mode(string $mode): string
    {
        return isset(self::MODES[$mode]) ? $mode : 'inline';
    }

    /**
     * Script handle for a given mode.
     */
    public static function handle(string $mode): string
    {
        return 'fvlc-sdk-' . self::normalize_mode($mode);
    }

    /**
     * Window global exposed by a mode's bundle (e.g. "FormVueInline").
     */
    public static function global_name(string $mode): string
    {
        return self::MODES[self::normalize_mode($mode)]['global'];
    }

    /**
     * Init method for a mode ("button" for inline/modal, "render" for contact/content).
     */
    public static function method_name(string $mode): string
    {
        return self::MODES[self::normalize_mode($mode)]['method'];
    }

    /**
     * Register all four SDK bundles (but don't enqueue — that happens on render).
     */
    public static function register_scripts(): void
    {
        foreach (self::MODES as $mode => $cfg) {
            wp_register_script(
                self::handle($mode),
                FVLC_SDK_URL . '/' . $cfg['bundle'],
                [],
                FVLC_VERSION,
                true
            );
        }
    }

    /**
     * Enqueue the bundle for a single mode. Called by shortcode/block/widget on render.
     */
    public static function enqueue(string $mode = 'inline'): void
    {
        // Ensure registration even if wp_enqueue_scripts already fired (e.g. late/AJAX render).
        if (!wp_script_is(self::handle($mode), 'registered')) {
            self::register_scripts();
        }
        wp_enqueue_script(self::handle($mode));
    }

    /**
     * Enqueue every bundle. Used in editor preview iframes where any mode may render.
     */
    public static function enqueue_all(): void
    {
        foreach (array_keys(self::MODES) as $mode) {
            self::enqueue($mode);
        }
    }

}
