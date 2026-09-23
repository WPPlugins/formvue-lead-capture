<?php
/**
 * Registers the four per-mode shortcodes and Gutenberg block render callbacks.
 * Each mode is its own component with only the options it supports:
 *
 *   [fvlc_inline]   → window.FormVueInline.button()   formId + button appearance + inputBorder
 *   [fvlc_modal]    → window.FormVueModal.button()     formId + embedId + button appearance
 *   [fvlc_contact]  → window.FormVueContact.render()   formId + embedId
 *   [fvlc_content]  → window.FormVueContent.render()   formId + embedId
 *
 * All four also accept locale and attribution (campaign/UTM/query-param) options.
 */

if (!defined('ABSPATH')) {
    exit;
}

class FVLC_Shortcode
{
    /** Modes that render an interactive button and accept button-appearance options. */
    private const BUTTON_MODES = ['inline', 'modal'];

    /** Keys the dedicated UTM attributes own; ignored inside the params attribute. */
    private const RESERVED_PARAM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];

    public static function init(): void
    {
        add_shortcode('fvlc_inline', [self::class, 'render_inline_shortcode']);
        add_shortcode('fvlc_modal', [self::class, 'render_modal_shortcode']);
        add_shortcode('fvlc_contact', [self::class, 'render_contact_shortcode']);
        add_shortcode('fvlc_content', [self::class, 'render_content_shortcode']);
    }

    // --- Shortcode handlers (one per mode) -----------------------------------

    public static function render_inline_shortcode($atts = []): string
    {
        return self::render_for('inline', (array) $atts);
    }

    public static function render_modal_shortcode($atts = []): string
    {
        return self::render_for('modal', (array) $atts);
    }

    public static function render_contact_shortcode($atts = []): string
    {
        return self::render_for('contact', (array) $atts);
    }

    public static function render_content_shortcode($atts = []): string
    {
        return self::render_for('content', (array) $atts);
    }

    // --- Gutenberg block render callbacks (one per mode) ---------------------

    public static function render_inline_block(array $attributes): string
    {
        return self::render_for('inline', self::block_atts($attributes, 'inline'));
    }

    public static function render_modal_block(array $attributes): string
    {
        return self::render_for('modal', self::block_atts($attributes, 'modal'));
    }

    public static function render_contact_block(array $attributes): string
    {
        return self::render_for('contact', self::block_atts($attributes, 'contact'));
    }

    public static function render_content_block(array $attributes): string
    {
        return self::render_for('content', self::block_atts($attributes, 'content'));
    }

    /**
     * Public entry for adapters (e.g. the Elementor widgets) that already know the
     * mode and pass raw shortcode-style attributes.
     */
    public static function render_shortcode_atts(string $mode, array $atts): string
    {
        return self::render_for(FVLC_Assets::normalize_mode($mode), $atts);
    }

    /**
     * Normalize raw shortcode attributes against the schema for a mode, then render.
     */
    private static function render_for(string $mode, array $atts): string
    {
        // Track which attributes the caller explicitly supplied (before defaults
        // are merged in). This lets an explicit empty label ("") hide the label,
        // while an absent label falls back to the settings / SDK default.
        $provided = array_keys($atts);
        $atts = shortcode_atts(self::attribute_defaults($mode), $atts, 'fvlc_' . $mode);
        return self::render($atts, $mode, $provided);
    }

    /**
     * Default attribute set for a mode. Only options the mode actually supports
     * are accepted; everything else is ignored at the shortcode boundary.
     */
    private static function attribute_defaults(string $mode): array
    {
        // Shared by every mode.
        $base = [
            'id'                => '',
            'locale'            => '',
            'mobile_new_tab'    => '',
            'campaign_id'       => '',
            'campaign_slug'     => '',
            'utm_source'        => '',
            'utm_medium'        => '',
            'utm_campaign'      => '',
            'utm_content'       => '',
            'utm_term'          => '',
            'pass_query_params' => '',
            'params'            => '',
        ];

        // embedId applies to modal/contact/content (not inline).
        if ($mode !== 'inline') {
            $base['embed_id'] = '';
        }

        // Button appearance applies to inline/modal only.
        if (in_array($mode, self::BUTTON_MODES, true)) {
            $base += [
                'text'              => '',
                'label'             => '',
                'size'              => '',
                'width'             => '',
                'height'            => '',
                'font_size'         => '',
                'border_radius'     => '',
                'glass'             => '',
                'variant'           => '',
                'button_color'      => '',
                'button_text_color' => '',
                'logo_color'        => '',
                'logo_icon_color'   => '',
                'label_color'       => '',
                'button_border'     => '',
            ];
            // inputBorder is inline-only.
            if ($mode === 'inline') {
                $base['input_border'] = '';
            }
        }

        return $base;
    }

    /**
     * Map camelCase block attributes to the snake_case shortcode attributes for a mode.
     */
    private static function block_atts(array $a, string $mode): array
    {
        $atts = [
            'id'                => $a['formId'] ?? '',
            'locale'            => $a['locale'] ?? '',
            'mobile_new_tab'    => $a['mobileNewTab'] ?? '',
            'campaign_id'       => $a['campaignId'] ?? '',
            'campaign_slug'     => $a['campaignSlug'] ?? '',
            'utm_source'        => $a['utmSource'] ?? '',
            'utm_medium'        => $a['utmMedium'] ?? '',
            'utm_campaign'      => $a['utmCampaign'] ?? '',
            'utm_content'       => $a['utmContent'] ?? '',
            'utm_term'          => $a['utmTerm'] ?? '',
            'pass_query_params' => $a['passQueryParams'] ?? '',
            'params'            => $a['params'] ?? '',
        ];

        if ($mode !== 'inline') {
            $atts['embed_id'] = $a['embedId'] ?? '';
        }

        if (in_array($mode, self::BUTTON_MODES, true)) {
            $atts += [
                'text'              => $a['text'] ?? '',
                'label'             => $a['label'] ?? '',
                'size'              => $a['size'] ?? '',
                'width'             => $a['width'] ?? '',
                'border_radius'     => isset($a['borderRadius']) ? (string) $a['borderRadius'] : '',
                'glass'             => !empty($a['glass']) ? '1' : '',
                'variant'           => $a['variant'] ?? '',
                'button_color'      => $a['buttonColor'] ?? '',
                'button_text_color' => $a['buttonTextColor'] ?? '',
                'logo_color'        => $a['logoColor'] ?? '',
                'logo_icon_color'   => $a['logoIconColor'] ?? '',
                'label_color'       => $a['labelColor'] ?? '',
                'button_border'     => $a['buttonBorder'] ?? '',
            ];
            // Omit an empty label so the block falls back to the default rather
            // than sending "" (which would explicitly hide it). The shortcode can
            // still hide it via an explicit label="".
            if (($atts['label'] ?? '') === '') {
                unset($atts['label']);
            }
            if ($mode === 'inline') {
                $atts['input_border'] = $a['inputBorder'] ?? '';
            }
        }

        return $atts;
    }

    /**
     * Core render logic shared by every mode. $mode is supplied by the caller
     * (shortcode or block callback), never read from attributes.
     */
    private static function render(array $atts, string $mode, array $provided = []): string
    {
        $mode = FVLC_Assets::normalize_mode($mode);
        $is_button = in_array($mode, self::BUTTON_MODES, true);

        // Merge with global settings (instance attrs override settings)
        $settings = FVLC_Settings::get_settings();

        $form_id = !empty($atts['id']) ? $atts['id'] : $settings['form_id'];
        if (empty($form_id)) {
            return '<!-- FormVue: No form ID specified -->';
        }

        // Enqueue the bundle for this mode
        FVLC_Assets::enqueue($mode);

        // Base options shared by every mode
        $options = [
            'formId'    => $form_id,
            '_platform' => 'wordpress-plugin',
        ];

        // Embed config id (optional; supported by modal/contact/content, not inline)
        if ($mode !== 'inline') {
            $embed_id = !empty($atts['embed_id']) ? $atts['embed_id'] : ($settings['embed_id'] ?? '');
            if (!empty($embed_id)) {
                $options['id'] = $embed_id;
            }
        }

        // Locale
        $locale = !empty($atts['locale']) ? $atts['locale'] : ($settings['locale'] ?? '');
        if (!empty($locale)) {
            $options['locale'] = $locale;
        }

        // Mobile new-tab override (tri-state: unset / true / false)
        $mobile_new_tab = self::tri_state($atts['mobile_new_tab'] ?? '', $settings['mobile_new_tab'] ?? '');
        if ($mobile_new_tab !== null) {
            $options['mobileNewTab'] = $mobile_new_tab;
        }

        // Attribution (campaign + UTM + query-param passthrough)
        $attribution = self::build_attribution($atts, $settings);
        if (!empty($attribution)) {
            $options['attribution'] = $attribution;
        }

        // Button-appearance options only apply to inline/modal
        if ($is_button) {
            self::apply_button_appearance($options, $atts, $settings, $mode, $provided);
        }

        // Generate unique ID for this instance
        $unique_id = 'fvlc-' . $mode . '-' . wp_unique_id();

        // JSON_HEX_TAG/HEX_AMP escape < > & so option values can never break out of
        // a <script> context (e.g. a "</script>" payload in a shortcode attribute).
        $json_options = wp_json_encode($options, JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP);
        $handle       = FVLC_Assets::handle($mode);
        $global       = FVLC_Assets::global_name($mode);
        $method       = FVLC_Assets::method_name($mode);

        // One init call per instance. Because this runs as inline script attached
        // AFTER the mode's bundle handle, window.<global> is guaranteed defined —
        // no polling needed.
        $init = sprintf(
            'window.%1$s&&%1$s.%2$s("#%3$s",%4$s);',
            $global,
            $method,
            esc_js($unique_id),
            $json_options
        );

        // Editor/preview contexts (Elementor edit & preview, or any render after
        // scripts were already printed) re-render via AJAX where footer inline
        // scripts are never emitted — so emit the init inline there using the core
        // wp_get_inline_script_tag() helper (no hand-built <script> markup). On the
        // normal front end, enqueue the init JS against the bundle handle so no
        // inline script is added to page markup at all.
        if (self::is_editor_preview() || wp_script_is($handle, 'done')) {
            return sprintf('<div id="%s"></div>', esc_attr($unique_id))
                . wp_get_inline_script_tag($init);
        }

        wp_add_inline_script($handle, $init);

        return sprintf('<div id="%s"></div>', esc_attr($unique_id));
    }

    /**
     * Whether we are rendering inside an editor/preview iframe (Elementor or the
     * block editor's server-rendered preview), where enqueued footer scripts do
     * not run and the init JS must be emitted inline next to the markup.
     */
    private static function is_editor_preview(): bool
    {
        if (
            did_action('elementor/loaded')
            && class_exists('\\Elementor\\Plugin')
            && \Elementor\Plugin::$instance
        ) {
            $el = \Elementor\Plugin::$instance;
            if (isset($el->editor) && $el->editor->is_edit_mode()) {
                return true;
            }
            if (isset($el->preview) && $el->preview->is_preview_mode()) {
                return true;
            }
        }

        // Block editor REST render (ServerSideRender) sets this query var.
        // Divi 5 also renders modules over REST inside the Visual Builder.
        if (defined('REST_REQUEST') && REST_REQUEST) {
            return true;
        }

        // Divi Visual Builder (front-end builder) page load.
        if (function_exists('et_core_is_fb_enabled') && et_core_is_fb_enabled()) {
            return true;
        }

        return false;
    }

    /**
     * Add inline/modal button-appearance options to the SDK options array.
     */
    private static function apply_button_appearance(array &$options, array $atts, array $settings, string $mode, array $provided = []): void
    {
        $text = !empty($atts['text']) ? $atts['text'] : $settings['text'];
        if (!empty($text)) {
            $options['text'] = $text;
        }

        // Label: an explicit attribute (even "") wins and can hide the label;
        // otherwise fall back to the settings default. When neither is set the
        // option is omitted so the SDK's default label applies.
        if (in_array('label', $provided, true)) {
            $options['label'] = (string) $atts['label'];
        } elseif (!empty($settings['label'])) {
            $options['label'] = $settings['label'];
        }

        $size = !empty($atts['size']) ? $atts['size'] : $settings['size'];
        if ($size !== 'md') {
            $options['size'] = $size;
        }

        $width = !empty($atts['width']) ? $atts['width'] : $settings['width'];
        if ($width !== 'auto') {
            $options['width'] = $width;
        }

        if (!empty($atts['height'])) {
            $options['height'] = (int) $atts['height'];
        }
        if (!empty($atts['font_size'])) {
            $options['fontSize'] = (int) $atts['font_size'];
        }
        if (!empty($atts['border_radius'])) {
            $options['borderRadius'] = (int) $atts['border_radius'];
        }

        $glass = !empty($atts['glass']) ? true : $settings['glass'];
        if ($glass) {
            $options['glass'] = true;
        }

        $variant = !empty($atts['variant']) ? $atts['variant'] : ($settings['variant'] ?? '');
        if (!empty($variant) && $variant !== 'default') {
            $options['variant'] = $variant;
        }

        // Colors — merge instance attrs with settings, only include non-empty
        $colors = [];
        $color_map = [
            'button_color'      => 'button',
            'button_text_color' => 'buttonText',
            'logo_color'        => 'logo',
            'logo_icon_color'   => 'logoIcon',
            'label_color'       => 'label',
        ];

        foreach ($color_map as $attr_key => $sdk_key) {
            $value = !empty($atts[$attr_key]) ? $atts[$attr_key] : ($settings[$attr_key] ?? '');
            if (!empty($value)) {
                $colors[$sdk_key] = $value;
            }
        }

        if (!empty($colors)) {
            $options['colors'] = $colors;
        }

        $button_border = !empty($atts['button_border']) ? $atts['button_border'] : $settings['button_border'];
        if (!empty($button_border)) {
            $options['buttonBorder'] = $button_border;
        }

        // inputBorder is inline-only
        if ($mode === 'inline') {
            $input_border = !empty($atts['input_border']) ? $atts['input_border'] : $settings['input_border'];
            if (!empty($input_border)) {
                $options['inputBorder'] = $input_border;
            }
        }
    }

    /**
     * Build the attribution object from attrs/settings. Returns [] when empty.
     */
    private static function build_attribution(array $atts, array $settings): array
    {
        $attribution = [];

        $campaign_id = !empty($atts['campaign_id']) ? $atts['campaign_id'] : ($settings['campaign_id'] ?? '');
        if (!empty($campaign_id)) {
            $attribution['campaignId'] = $campaign_id;
        }

        $campaign_slug = !empty($atts['campaign_slug']) ? $atts['campaign_slug'] : ($settings['campaign_slug'] ?? '');
        if (!empty($campaign_slug)) {
            $attribution['campaignSlug'] = $campaign_slug;
        }

        $utm = [];
        $utm_map = [
            'utm_source'   => 'source',
            'utm_medium'   => 'medium',
            'utm_campaign' => 'campaign',
            'utm_content'  => 'content',
            'utm_term'     => 'term',
        ];
        foreach ($utm_map as $attr_key => $sdk_key) {
            $value = !empty($atts[$attr_key]) ? $atts[$attr_key] : ($settings[$attr_key] ?? '');
            if (!empty($value)) {
                $utm[$sdk_key] = $value;
            }
        }
        if (!empty($utm)) {
            $attribution['utm'] = $utm;
        }

        $pass_query_params = self::tri_state($atts['pass_query_params'] ?? '', $settings['pass_query_params'] ?? '');
        if ($pass_query_params !== null) {
            $attribution['passQueryParams'] = $pass_query_params;
        }

        // Attribution metadata is the same channel the SDK uses for params read
        // off the page URL.
        $params = array_merge(
            self::parse_params($settings['params'] ?? ''),
            self::parse_params($atts['params'] ?? '')
        );
        if (!empty($params)) {
            $attribution['metadata'] = $params;
        }

        return $attribution;
    }

    /**
     * Parse a query-string attribute ("a=b&c=d", leading "?" optional) into a
     * flat key/value map. Keys stay case-sensitive: they must match the form
     * field names they prefill. UTM keys are dropped, or the share URL gets
     * written twice.
     *
     * The pairs are split by hand. wp_parse_str() applies PHP's key mangling,
     * which rewrites "contact.first_name" to "contact_first_name" and targets
     * a field the editor preview never targets. Must stay in step with
     * parseParams() in blocks/shared/sdk.js, which reads the same string with
     * URLSearchParams.
     */
    private static function parse_params($raw): array
    {
        if (!is_string($raw) || trim($raw) === '') {
            return [];
        }

        $params = [];
        foreach (explode('&', ltrim(trim($raw), '?')) as $pair) {
            if ($pair === '') {
                continue;
            }
            $split = explode('=', $pair, 2);
            $key = trim(urldecode($split[0]));
            $value = isset($split[1]) ? urldecode($split[1]) : '';
            if ($key === '' || !preg_match('/^[A-Za-z0-9_.-]+$/', $key)) {
                continue;
            }
            if (in_array(strtolower($key), self::RESERVED_PARAM_KEYS, true)) {
                continue;
            }
            $params[$key] = sanitize_text_field($value);
        }

        return $params;
    }

    /**
     * Resolve a tri-state boolean: attribute overrides setting; returns null when unset.
     */
    private static function tri_state($attr_value, $setting_value): ?bool
    {
        $raw = ($attr_value !== '' && $attr_value !== null) ? $attr_value : $setting_value;
        if ($raw === '' || $raw === null) {
            return null;
        }
        return in_array(strtolower((string) $raw), ['1', 'true', 'yes', 'on'], true);
    }
}
