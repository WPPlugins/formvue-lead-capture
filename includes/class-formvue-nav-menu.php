<?php
/**
 * Native nav-menu integration.
 *
 * Lets a FormVue button live directly inside a WordPress menu (e.g. a header
 * "Request a Quote" CTA) instead of a plain link. Two entry points:
 *
 *   1. A "FormVue Button" meta box in Appearance → Menus (appears alongside
 *      "Custom Links") with an "Add to Menu" button that drops a placeholder
 *      link item. The user then expands the item to configure it.
 *   2. Per-item fields on every menu item — a "Show as FormVue button" toggle
 *      plus mode / form ID / appearance — saved as menu-item post meta.
 *
 * On the front end, enabled items have their anchor markup replaced with the
 * FormVue widget via the shared shortcode renderer (so asset loading and the
 * init snippet are identical to the shortcode/block/Elementor paths).
 *
 * Only inline/modal (button) modes are offered — the form modes (contact/
 * content) are full embedded flows, not menu CTAs. Modal is the default since
 * it overlays the page without disturbing the menu layout.
 *
 * Caveat: replacement runs through the `walker_nav_menu_start_el` filter. A
 * theme that ships a fully custom menu walker which never calls that filter
 * won't render the button — that is a per-theme limitation no plugin can work
 * around generically.
 */

if (!defined('ABSPATH')) {
    exit;
}

class FVLC_Nav_Menu
{
    /** Capability required to edit menus (same as core nav-menus.php). */
    private const CAP = 'edit_theme_options';

    /** Modes offered for menu items (button modes only). */
    private const MENU_MODES = ['modal', 'inline'];

    /** Meta keys persisted per menu item. */
    private const META = [
        'enabled'  => '_fvlc_enabled',
        'mode'     => '_fvlc_mode',
        'form_id'  => '_fvlc_form_id',
        'embed_id' => '_fvlc_embed_id',
        'text'     => '_fvlc_text',
        'label'    => '_fvlc_label',
    ];

    public static function init(): void
    {
        // Meta box + admin assets on the Appearance → Menus screen.
        add_action('admin_head-nav-menus.php', [self::class, 'register_meta_box']);
        add_action('admin_enqueue_scripts', [self::class, 'enqueue_admin_assets']);

        // Per-item fields (WP 5.4+) and their save handler.
        add_action('wp_nav_menu_item_custom_fields', [self::class, 'render_item_fields'], 10, 4);
        add_action('wp_update_nav_menu_item', [self::class, 'save_item_fields'], 10, 2);

        // Front-end rendering.
        add_filter('walker_nav_menu_start_el', [self::class, 'render_menu_item'], 10, 4);
    }

    // --- Appearance → Menus meta box -----------------------------------------

    public static function register_meta_box(): void
    {
        add_meta_box(
            'fvlc-nav-menu',
            __('FormVue Button', 'formvue-lead-capture'),
            [self::class, 'render_meta_box'],
            'nav-menus',
            'side',
            'default'
        );
    }

    public static function render_meta_box(): void
    {
        ?>
        <div class="fvlc-nav-menu-box" id="fvlc-nav-menu-box">
            <p class="description">
                <?php esc_html_e('Add a FormVue button to this menu. After it appears in the menu, expand the item and enable "Show as FormVue button" to pick the form and mode.', 'formvue-lead-capture'); ?>
            </p>
            <p>
                <label for="fvlc-item-label"><strong><?php esc_html_e('Link Text', 'formvue-lead-capture'); ?></strong></label><br>
                <input type="text" id="fvlc-item-label" class="regular-text" value="<?php echo esc_attr__('Request a Quote', 'formvue-lead-capture'); ?>">
            </p>
            <p class="button-controls">
                <button type="button" class="button button-primary" id="fvlc-add-to-menu">
                    <?php esc_html_e('Add to Menu', 'formvue-lead-capture'); ?>
                </button>
            </p>
        </div>
        <?php
    }

    public static function enqueue_admin_assets(string $hook): void
    {
        if ($hook !== 'nav-menus.php') {
            return;
        }

        // Bind the meta box button to core's own add-link routine so the new item
        // is a standard Custom Link — robust across WP versions, no custom AJAX.
        $js = <<<'JS'
(function () {
    function syncBox(box) {
        if (!box) { return; }
        var cb = box.querySelector('input[type=checkbox][name^="menu-item-fvlc-enabled"]');
        if (!cb) { return; }
        var deps = box.querySelectorAll('.fvlc-dependent');
        for (var i = 0; i < deps.length; i++) {
            deps[i].style.display = cb.checked ? '' : 'none';
        }
    }
    function bind() {
        var btn = document.getElementById('fvlc-add-to-menu');
        if (btn && window.wpNavMenu && typeof window.wpNavMenu.addLinkToMenu === 'function') {
            btn.addEventListener('click', function (e) {
                e.preventDefault();
                var input = document.getElementById('fvlc-item-label');
                var label = (input && input.value.trim()) || 'Request a Quote';
                window.wpNavMenu.addLinkToMenu('#', label, window.wpNavMenu.addMenuItemToBottom);
            });
        }
        // Show the dependent fields only when "Show as FormVue button" is checked.
        document.addEventListener('change', function (e) {
            var t = e.target;
            if (t && t.name && t.name.indexOf('menu-item-fvlc-enabled') === 0) {
                syncBox(t.closest('.fvlc-item-fields'));
            }
        });
        var boxes = document.querySelectorAll('.fvlc-item-fields');
        for (var i = 0; i < boxes.length; i++) {
            syncBox(boxes[i]);
        }
    }
    if (document.readyState !== 'loading') {
        bind();
    } else {
        document.addEventListener('DOMContentLoaded', bind);
    }
})();
JS;
        // 'nav-menu' is core's script that defines window.wpNavMenu; attach after it.
        wp_add_inline_script('nav-menu', $js);

        $css = '.fvlc-item-fields{margin:5px 0;padding:8px 0 0;border-top:1px solid #dcdcde}'
            . '.fvlc-item-fields .fvlc-field{margin:0 0 8px}'
            . '.fvlc-item-fields label{display:block;font-weight:600;margin-bottom:2px}'
            . '.fvlc-item-fields input[type=text],.fvlc-item-fields select{width:100%;max-width:100%}';
        wp_add_inline_style('nav-menus', $css);
    }

    // --- Per-item edit fields -------------------------------------------------

    /**
     * Render FormVue fields for a single menu item in the editor.
     * Hooked to `wp_nav_menu_item_custom_fields` (WP 5.4+).
     *
     * @param int    $item_id Menu item (post) ID.
     * @param object $item    Menu item object.
     */
    public static function render_item_fields($item_id, $item, $depth = 0, $args = null): void
    {
        $enabled  = get_post_meta($item_id, self::META['enabled'], true);
        $mode     = get_post_meta($item_id, self::META['mode'], true) ?: 'modal';
        $form_id  = get_post_meta($item_id, self::META['form_id'], true);
        $embed_id = get_post_meta($item_id, self::META['embed_id'], true);
        $text     = get_post_meta($item_id, self::META['text'], true);
        $label    = get_post_meta($item_id, self::META['label'], true);

        $field_id = static function (string $key) use ($item_id): string {
            return 'edit-menu-item-fvlc-' . $key . '-' . $item_id;
        };
        $field_name = static function (string $key) use ($item_id): string {
            return 'menu-item-fvlc-' . $key . '[' . $item_id . ']';
        };
        ?>
        <div class="fvlc-item-fields description-wide">
            <p class="fvlc-field">
                <label>
                    <input type="checkbox"
                        id="<?php echo esc_attr($field_id('enabled')); ?>"
                        name="<?php echo esc_attr($field_name('enabled')); ?>"
                        value="1" <?php checked($enabled, '1'); ?>>
                    <?php esc_html_e('Show as FormVue button', 'formvue-lead-capture'); ?>
                </label>
            </p>
            <p class="fvlc-field fvlc-dependent">
                <label for="<?php echo esc_attr($field_id('mode')); ?>"><?php esc_html_e('FormVue Mode', 'formvue-lead-capture'); ?></label>
                <select id="<?php echo esc_attr($field_id('mode')); ?>" name="<?php echo esc_attr($field_name('mode')); ?>">
                    <option value="modal" <?php selected($mode, 'modal'); ?>><?php esc_html_e('Modal (overlay popup)', 'formvue-lead-capture'); ?></option>
                    <option value="inline" <?php selected($mode, 'inline'); ?>><?php esc_html_e('Inline (expands in place)', 'formvue-lead-capture'); ?></option>
                </select>
            </p>
            <p class="fvlc-field fvlc-dependent">
                <label for="<?php echo esc_attr($field_id('formid')); ?>"><?php esc_html_e('Form ID', 'formvue-lead-capture'); ?></label>
                <input type="text" id="<?php echo esc_attr($field_id('formid')); ?>"
                    name="<?php echo esc_attr($field_name('formid')); ?>"
                    value="<?php echo esc_attr($form_id); ?>"
                    placeholder="<?php esc_attr_e('Defaults to Settings → FormVue', 'formvue-lead-capture'); ?>">
            </p>
            <p class="fvlc-field fvlc-dependent">
                <label for="<?php echo esc_attr($field_id('embedid')); ?>"><?php esc_html_e('Embed Config ID', 'formvue-lead-capture'); ?></label>
                <input type="text" id="<?php echo esc_attr($field_id('embedid')); ?>"
                    name="<?php echo esc_attr($field_name('embedid')); ?>"
                    value="<?php echo esc_attr($embed_id); ?>"
                    placeholder="<?php esc_attr_e('Optional', 'formvue-lead-capture'); ?>">
            </p>
            <p class="fvlc-field fvlc-dependent">
                <label for="<?php echo esc_attr($field_id('text')); ?>"><?php esc_html_e('Button Text', 'formvue-lead-capture'); ?></label>
                <input type="text" id="<?php echo esc_attr($field_id('text')); ?>"
                    name="<?php echo esc_attr($field_name('text')); ?>"
                    value="<?php echo esc_attr($text); ?>"
                    placeholder="<?php esc_attr_e('Overrides the link text', 'formvue-lead-capture'); ?>">
            </p>
            <p class="fvlc-field fvlc-dependent">
                <label for="<?php echo esc_attr($field_id('label')); ?>"><?php esc_html_e('Label (above button)', 'formvue-lead-capture'); ?></label>
                <input type="text" id="<?php echo esc_attr($field_id('label')); ?>"
                    name="<?php echo esc_attr($field_name('label')); ?>"
                    value="<?php echo esc_attr($label); ?>">
            </p>
        </div>
        <?php
    }

    /**
     * Persist FormVue fields for a menu item on menu save.
     * Hooked to `wp_update_nav_menu_item`.
     *
     * The menu admin page verifies its own nonce before this action fires;
     * we still gate on capability and only touch items actually present in the
     * submitted form (detected via the always-posted mode <select>).
     *
     * @param int $menu_id          Menu term ID (unused).
     * @param int $menu_item_db_id  Menu item (post) ID.
     */
    public static function save_item_fields($menu_id, $menu_item_db_id): void
    {
        // phpcs:disable WordPress.Security.NonceVerification.Missing -- nonce verified by core nav-menus.php before this action.
        if (!isset($_POST['menu-item-fvlc-mode'][$menu_item_db_id])) {
            return;
        }
        if (!current_user_can(self::CAP)) {
            return;
        }

        $enabled = !empty($_POST['menu-item-fvlc-enabled'][$menu_item_db_id]);

        $mode = sanitize_key(wp_unslash($_POST['menu-item-fvlc-mode'][$menu_item_db_id]));
        if (!in_array($mode, self::MENU_MODES, true)) {
            $mode = 'modal';
        }

        $form_id  = self::posted_text('menu-item-fvlc-formid', $menu_item_db_id);
        $embed_id = self::posted_text('menu-item-fvlc-embedid', $menu_item_db_id);
        $text     = self::posted_text('menu-item-fvlc-text', $menu_item_db_id);
        $label    = self::posted_text('menu-item-fvlc-label', $menu_item_db_id);
        // phpcs:enable WordPress.Security.NonceVerification.Missing

        // The mode <select> posts for every item in the menu (default "modal"),
        // so only items the user actually toggled on may carry FormVue meta —
        // otherwise plain links get silently stamped. When off, clear everything.
        if (!$enabled) {
            foreach (self::META as $meta_key) {
                delete_post_meta($menu_item_db_id, $meta_key);
            }
            return;
        }

        update_post_meta($menu_item_db_id, self::META['enabled'], '1');
        update_post_meta($menu_item_db_id, self::META['mode'], $mode);
        self::set_or_delete($menu_item_db_id, self::META['form_id'], $form_id);
        self::set_or_delete($menu_item_db_id, self::META['embed_id'], $embed_id);
        self::set_or_delete($menu_item_db_id, self::META['text'], $text);
        self::set_or_delete($menu_item_db_id, self::META['label'], $label);
    }

    // --- Front-end rendering --------------------------------------------------

    /**
     * Replace an enabled menu item's anchor markup with the FormVue widget.
     * Hooked to `walker_nav_menu_start_el` (the surrounding <li> is untouched,
     * so the theme's menu-item classes/spacing still apply).
     *
     * @param string $item_output The item's inner HTML (the anchor).
     * @param object $item        Menu item object.
     * @return string
     */
    public static function render_menu_item($item_output, $item, $depth = 0, $args = null): string
    {
        if (is_admin()) {
            return $item_output;
        }
        if (empty($item->ID) || get_post_meta($item->ID, self::META['enabled'], true) !== '1') {
            return $item_output;
        }

        $mode = get_post_meta($item->ID, self::META['mode'], true);
        if (!in_array($mode, self::MENU_MODES, true)) {
            $mode = 'modal';
        }

        // Resolve the form ID up front: item meta, else the global default. With
        // neither, keep the original link rather than emitting an empty widget —
        // this is the explicit guard (no inspection of the rendered markup).
        $form_id = (string) get_post_meta($item->ID, self::META['form_id'], true);
        if ($form_id === '') {
            $settings = FVLC_Settings::get_settings();
            if (empty($settings['form_id'])) {
                return $item_output;
            }
        }

        $atts = [
            'id'       => $form_id,
            'embed_id' => get_post_meta($item->ID, self::META['embed_id'], true),
            'text'     => get_post_meta($item->ID, self::META['text'], true),
            'label'    => get_post_meta($item->ID, self::META['label'], true),
        ];
        // Drop empties so settings defaults apply. (inline mode ignores embed_id.)
        $atts = array_filter($atts, static function ($v) {
            return $v !== '' && $v !== null && $v !== false;
        });

        $markup = FVLC_Shortcode::render_shortcode_atts($mode, $atts);
        if (trim($markup) === '') {
            return $item_output;
        }

        // Preserve any wrapping the default walker placed around the item.
        $before = isset($args->before) ? $args->before : '';
        $after  = isset($args->after) ? $args->after : '';

        return $before . $markup . $after;
    }

    // --- Helpers --------------------------------------------------------------

    private static function posted_text(string $key, int $item_id): string
    {
        // phpcs:ignore WordPress.Security.NonceVerification.Missing -- see save_item_fields().
        $raw = $_POST[$key][$item_id] ?? '';
        return sanitize_text_field(wp_unslash($raw));
    }

    private static function set_or_delete(int $item_id, string $meta_key, string $value): void
    {
        if ($value === '') {
            delete_post_meta($item_id, $meta_key);
        } else {
            update_post_meta($item_id, $meta_key, $value);
        }
    }
}
