<?php
/**
 * Post-activation onboarding.
 *
 * After the plugin is activated, shows a single dismissible admin notice asking
 * the user to set a default Form ID in Settings → FormVue. The notice never
 * blocks the plugin (it works without any setup) and disappears once a default
 * Form ID is saved or the user dismisses it. Per-instance Form IDs set in the
 * block / Elementor / shortcode always override the default.
 */

if (!defined('ABSPATH')) {
    exit;
}

class FVLC_Onboarding
{
    private const FLAG = 'fvlc_show_welcome';
    private const DISMISS_ACTION = 'fvlc_dismiss_welcome';

    public static function init(): void
    {
        add_action('admin_notices', [self::class, 'render_notice']);
        add_action('admin_post_' . self::DISMISS_ACTION, [self::class, 'handle_dismiss']);
    }

    /**
     * Called from register_activation_hook — flags that the welcome notice should show.
     */
    public static function on_activate(): void
    {
        // Only prompt first-time users who haven't already configured a default Form ID.
        $settings = get_option('fvlc_settings', []);
        if (empty($settings['form_id'])) {
            update_option(self::FLAG, '1');
        }
    }

    /**
     * Called from register_deactivation_hook — clears the flag.
     */
    public static function on_deactivate(): void
    {
        delete_option(self::FLAG);
    }

    public static function render_notice(): void
    {
        if (!current_user_can('manage_options')) {
            return;
        }
        if (get_option(self::FLAG) !== '1') {
            return;
        }
        // If a default Form ID already exists, the prompt is no longer needed.
        $settings = get_option('fvlc_settings', []);
        if (!empty($settings['form_id'])) {
            delete_option(self::FLAG);
            return;
        }

        $settings_url = admin_url('options-general.php?page=fvlc');
        $dismiss_url  = wp_nonce_url(
            admin_url('admin-post.php?action=' . self::DISMISS_ACTION),
            self::DISMISS_ACTION
        );
        ?>
        <div class="notice notice-info is-dismissible">
            <p>
                <strong><?php esc_html_e('FormVue is ready.', 'formvue-lead-capture'); ?></strong>
                <?php esc_html_e('Set a default Form ID so your widgets work out of the box. You can always override it per widget in the block, Elementor, or shortcode.', 'formvue-lead-capture'); ?>
            </p>
            <p>
                <a href="<?php echo esc_url($settings_url); ?>" class="button button-primary">
                    <?php esc_html_e('Set default Form ID', 'formvue-lead-capture'); ?>
                </a>
                <a href="<?php echo esc_url($dismiss_url); ?>" class="button-link" style="margin-left:8px;">
                    <?php esc_html_e('Dismiss', 'formvue-lead-capture'); ?>
                </a>
            </p>
        </div>
        <?php
    }

    public static function handle_dismiss(): void
    {
        if (!current_user_can('manage_options')) {
            wp_die('', '', ['response' => 403]);
        }
        check_admin_referer(self::DISMISS_ACTION);
        delete_option(self::FLAG);
        wp_safe_redirect(wp_get_referer() ?: admin_url());
        exit;
    }
}
