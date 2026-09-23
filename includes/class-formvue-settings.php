<?php
/**
 * WP Admin settings page: Settings → FormVue.
 * All settings stored in a single option: 'fvlc_settings'.
 */

if (!defined('ABSPATH')) {
    exit;
}

class FVLC_Settings
{
    private const OPTION_NAME = 'fvlc_settings';
    private const PAGE_SLUG = 'fvlc';

    public static function init(): void
    {
        add_action('admin_menu', [self::class, 'add_settings_page']);
        add_action('admin_init', [self::class, 'register_settings']);
    }

    /**
     * Get all settings with defaults.
     */
    public static function get_settings(): array
    {
        $defaults = [
            'form_id'           => '',
            'embed_id'          => '',
            'locale'            => '',
            'size'              => 'md',
            'width'             => 'auto',
            'text'              => '',
            'label'             => '',
            'glass'             => false,
            'variant'           => 'default',
            'button_color'      => '',
            'button_text_color' => '',
            'logo_color'        => '',
            'logo_icon_color'   => '',
            'label_color'       => '',
            'button_border'     => '',
            'input_border'      => '',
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

        $saved = get_option(self::OPTION_NAME, []);
        return wp_parse_args($saved, $defaults);
    }

    public static function add_settings_page(): void
    {
        add_options_page(
            __('FormVue Settings', 'formvue-lead-capture'),
            __('FormVue', 'formvue-lead-capture'),
            'manage_options',
            self::PAGE_SLUG,
            [self::class, 'render_page']
        );
    }

    public static function register_settings(): void
    {
        register_setting(self::PAGE_SLUG, self::OPTION_NAME, [
            'sanitize_callback' => [self::class, 'sanitize'],
        ]);

        // General section
        add_settings_section('fvlc_general', __('General', 'formvue-lead-capture'), null, self::PAGE_SLUG);

        self::add_field('form_id', __('Default Form ID', 'formvue-lead-capture'), 'text', 'fvlc_general');
        self::add_field('embed_id', __('Embed Config ID', 'formvue-lead-capture'), 'text', 'fvlc_general', __('Optional — modal/contact/content', 'formvue-lead-capture'));
        self::add_field('locale', __('Locale', 'formvue-lead-capture'), 'text', 'fvlc_general', 'e.g. en-US');
        self::add_field('text', __('Button Text', 'formvue-lead-capture'), 'text', 'fvlc_general', 'Start Your Free Estimate');
        self::add_field('label', __('Label Text', 'formvue-lead-capture'), 'text', 'fvlc_general', 'Get Faster Quotes With Video:');
        self::add_field('size', __('Size', 'formvue-lead-capture'), 'select', 'fvlc_general', '', [
            'sm' => __('Small', 'formvue-lead-capture'),
            'md' => __('Medium', 'formvue-lead-capture'),
            'lg' => __('Large', 'formvue-lead-capture'),
        ]);
        self::add_field('width', __('Width', 'formvue-lead-capture'), 'select', 'fvlc_general', '', [
            'auto' => __('Auto (fit content)', 'formvue-lead-capture'),
            'full' => __('Full Width', 'formvue-lead-capture'),
        ]);
        self::add_field('variant', __('Variant', 'formvue-lead-capture'), 'select', 'fvlc_general', '', [
            'default' => __('Default', 'formvue-lead-capture'),
            'primary' => __('Primary', 'formvue-lead-capture'),
            'outline' => __('Outline', 'formvue-lead-capture'),
        ]);
        self::add_field('glass', __('Glass Effect', 'formvue-lead-capture'), 'checkbox', 'fvlc_general');
        self::add_field('mobile_new_tab', __('Mobile: Open in New Tab', 'formvue-lead-capture'), 'select', 'fvlc_general', '', [
            ''    => __('SDK default', 'formvue-lead-capture'),
            'yes' => __('New tab', 'formvue-lead-capture'),
            'no'  => __('Same tab', 'formvue-lead-capture'),
        ]);

        // Colors section
        add_settings_section('fvlc_colors', __('Custom Colors', 'formvue-lead-capture'), function () {
            echo '<p>' . esc_html__('Leave empty to use defaults.', 'formvue-lead-capture') . '</p>';
        }, self::PAGE_SLUG);

        self::add_field('button_color', __('Button Background', 'formvue-lead-capture'), 'color', 'fvlc_colors');
        self::add_field('button_text_color', __('Button Text', 'formvue-lead-capture'), 'color', 'fvlc_colors');
        self::add_field('logo_color', __('Logo Background', 'formvue-lead-capture'), 'color', 'fvlc_colors');
        self::add_field('logo_icon_color', __('Logo Icon', 'formvue-lead-capture'), 'color', 'fvlc_colors');
        self::add_field('label_color', __('Label Text', 'formvue-lead-capture'), 'color', 'fvlc_colors');

        // Borders section
        add_settings_section('fvlc_borders', __('Borders', 'formvue-lead-capture'), function () {
            echo '<p>' . esc_html__('Useful when the button blends into the background.', 'formvue-lead-capture') . '</p>';
        }, self::PAGE_SLUG);

        self::add_field('button_border', __('Button Border', 'formvue-lead-capture'), 'text', 'fvlc_borders', 'e.g. 1px solid #ccc');
        self::add_field('input_border', __('Input Border', 'formvue-lead-capture'), 'text', 'fvlc_borders', 'e.g. 1px solid #ddd');

        // Attribution section
        add_settings_section('fvlc_attribution', __('Attribution & Tracking', 'formvue-lead-capture'), function () {
            echo '<p>' . esc_html__('Optional campaign and UTM attribution sent with every lead. Per-instance attributes override these defaults. Extra Params takes a query string and prefills the form with it.', 'formvue-lead-capture') . '</p>';
        }, self::PAGE_SLUG);

        self::add_field('campaign_id', __('Campaign ID', 'formvue-lead-capture'), 'text', 'fvlc_attribution');
        self::add_field('campaign_slug', __('Campaign Slug', 'formvue-lead-capture'), 'text', 'fvlc_attribution', 'e.g. auto');
        self::add_field('utm_source', __('UTM Source', 'formvue-lead-capture'), 'text', 'fvlc_attribution');
        self::add_field('utm_medium', __('UTM Medium', 'formvue-lead-capture'), 'text', 'fvlc_attribution');
        self::add_field('utm_campaign', __('UTM Campaign', 'formvue-lead-capture'), 'text', 'fvlc_attribution');
        self::add_field('utm_content', __('UTM Content', 'formvue-lead-capture'), 'text', 'fvlc_attribution');
        self::add_field('utm_term', __('UTM Term', 'formvue-lead-capture'), 'text', 'fvlc_attribution');
        self::add_field('pass_query_params', __('Pass Page Query Params', 'formvue-lead-capture'), 'select', 'fvlc_attribution', '', [
            ''    => __('SDK default (on)', 'formvue-lead-capture'),
            'yes' => __('On', 'formvue-lead-capture'),
            'no'  => __('Off', 'formvue-lead-capture'),
        ]);
        self::add_field('params', __('Extra Params', 'formvue-lead-capture'), 'text', 'fvlc_attribution', 'e.g. service_type=permanent_architectural_lighting&city=austin');
    }

    private static function add_field(string $key, string $title, string $type, string $section, string $placeholder = '', array $options = []): void
    {
        add_settings_field(
            'fvlc_' . $key,
            $title,
            function () use ($key, $type, $placeholder, $options) {
                $settings = self::get_settings();
                $value = $settings[$key] ?? '';
                $name = self::OPTION_NAME . '[' . $key . ']';

                switch ($type) {
                    case 'text':
                        printf(
                            '<input type="text" name="%s" value="%s" placeholder="%s" class="regular-text">',
                            esc_attr($name),
                            esc_attr($value),
                            esc_attr($placeholder)
                        );
                        break;

                    case 'color':
                        // Hex text input (not <input type="color">, which can never be
                        // empty and would store #000000 on save, overriding SDK defaults).
                        // An empty value means "use the SDK's default brand color".
                        printf(
                            '<input type="text" name="%s" value="%s" placeholder="%s" class="regular-text" pattern="#?[A-Fa-f0-9]{3,8}">',
                            esc_attr($name),
                            esc_attr($value),
                            esc_attr__('Leave empty for default, e.g. #007145', 'formvue-lead-capture')
                        );
                        break;

                    case 'select':
                        printf('<select name="%s">', esc_attr($name));
                        foreach ($options as $val => $label) {
                            printf(
                                '<option value="%s" %s>%s</option>',
                                esc_attr($val),
                                selected($value, $val, false),
                                esc_html($label)
                            );
                        }
                        echo '</select>';
                        break;

                    case 'checkbox':
                        printf(
                            '<input type="checkbox" name="%s" value="1" %s>',
                            esc_attr($name),
                            checked($value, true, false)
                        );
                        break;
                }
            },
            self::PAGE_SLUG,
            $section
        );
    }

    public static function sanitize(array $input): array
    {
        $sanitized = [];

        $text_fields = [
            'form_id', 'embed_id', 'locale', 'text', 'label', 'button_border', 'input_border',
            'campaign_id', 'campaign_slug',
            'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term',
            'params',
        ];
        foreach ($text_fields as $field) {
            $sanitized[$field] = sanitize_text_field($input[$field] ?? '');
        }

        $color_fields = ['button_color', 'button_text_color', 'logo_color', 'logo_icon_color', 'label_color'];
        foreach ($color_fields as $field) {
            $sanitized[$field] = sanitize_hex_color($input[$field] ?? '');
        }

        $sanitized['size'] = in_array($input['size'] ?? '', ['sm', 'md', 'lg'], true) ? $input['size'] : 'md';
        $sanitized['width'] = in_array($input['width'] ?? '', ['auto', 'full'], true) ? $input['width'] : 'auto';
        $sanitized['variant'] = in_array($input['variant'] ?? '', ['default', 'primary', 'outline'], true) ? $input['variant'] : 'default';
        $sanitized['glass'] = !empty($input['glass']);

        $tri = ['', 'yes', 'no'];
        $sanitized['mobile_new_tab'] = in_array($input['mobile_new_tab'] ?? '', $tri, true) ? $input['mobile_new_tab'] : '';
        $sanitized['pass_query_params'] = in_array($input['pass_query_params'] ?? '', $tri, true) ? $input['pass_query_params'] : '';

        return $sanitized;
    }

    public static function render_page(): void
    {
        if (!current_user_can('manage_options')) {
            return;
        }
        ?>
        <div class="wrap">
            <h1><?php echo esc_html(get_admin_page_title()); ?></h1>
            <form action="options.php" method="post">
                <?php
                settings_fields(self::PAGE_SLUG);
                do_settings_sections(self::PAGE_SLUG);
                submit_button();
                ?>
            </form>

            <hr>
            <h2><?php esc_html_e('Shortcode Usage', 'formvue-lead-capture'); ?></h2>
            <p><code>[fvlc_inline id="your-form-id"]</code> — <?php esc_html_e('Inline button', 'formvue-lead-capture'); ?></p>
            <p><code>[fvlc_modal id="abc-123" embed_id="..."]</code> — <?php esc_html_e('Modal popup', 'formvue-lead-capture'); ?></p>
            <p><code>[fvlc_contact id="abc-123" embed_id="..."]</code> — <?php esc_html_e('Embedded contact form', 'formvue-lead-capture'); ?></p>
            <p><code>[fvlc_content id="abc-123" embed_id="..."]</code> — <?php esc_html_e('Coupon content flow', 'formvue-lead-capture'); ?></p>
            <p><?php esc_html_e('Each shortcode uses the defaults above when an attribute is omitted.', 'formvue-lead-capture'); ?></p>
        </div>
        <?php
    }
}
