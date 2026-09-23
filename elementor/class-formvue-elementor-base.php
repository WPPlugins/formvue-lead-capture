<?php
/**
 * Shared base for the FormVue Elementor widgets. Each concrete widget declares
 * its mode and the control groups it needs; this base provides the reusable
 * control builders and the render() that delegates to the matching shortcode.
 */

if (!defined('ABSPATH')) {
    exit;
}

abstract class FVLC_Elementor_Base extends \Elementor\Widget_Base
{
    /** One of: inline, modal, contact, content. */
    protected string $mode = 'inline';

    public function get_categories(): array
    {
        return ['general'];
    }

    public function get_keywords(): array
    {
        return ['formvue', 'lead', 'phone', 'video', 'estimate', $this->mode];
    }

    /** Whether this mode renders an interactive button (inline/modal). */
    protected function is_button_mode(): bool
    {
        return in_array($this->mode, ['inline', 'modal'], true);
    }

    // --- Reusable control groups ---------------------------------------------

    protected function add_connection_controls(): void
    {
        $this->add_control('form_id', [
            'label'       => __('Form ID', 'formvue-lead-capture'),
            'type'        => \Elementor\Controls_Manager::TEXT,
            'placeholder' => __('Enter your FormVue form ID', 'formvue-lead-capture'),
        ]);

        if ($this->mode !== 'inline') {
            $this->add_control('embed_id', [
                'label'       => __('Embed Config ID', 'formvue-lead-capture'),
                'type'        => \Elementor\Controls_Manager::TEXT,
                'placeholder' => __('Optional', 'formvue-lead-capture'),
            ]);
        }

        $this->add_control('locale', [
            'label'       => __('Locale', 'formvue-lead-capture'),
            'type'        => \Elementor\Controls_Manager::TEXT,
            'placeholder' => 'e.g. en-US',
        ]);
    }

    protected function add_button_content_controls(): void
    {
        $this->add_control('button_text', [
            'label'       => __('Button Text', 'formvue-lead-capture'),
            'type'        => \Elementor\Controls_Manager::TEXT,
            'default'     => '',
            'placeholder' => 'Start Your Free Estimate',
        ]);

        $this->add_control('label_text', [
            'label'       => __('Label Text', 'formvue-lead-capture'),
            'type'        => \Elementor\Controls_Manager::TEXT,
            'default'     => '',
            'placeholder' => 'Get Faster Quotes With Video:',
        ]);

        $this->add_control('size', [
            'label'   => __('Size', 'formvue-lead-capture'),
            'type'    => \Elementor\Controls_Manager::SELECT,
            'default' => 'md',
            'options' => [
                'sm' => __('Small', 'formvue-lead-capture'),
                'md' => __('Medium', 'formvue-lead-capture'),
                'lg' => __('Large', 'formvue-lead-capture'),
            ],
        ]);

        $this->add_control('width', [
            'label'   => __('Width', 'formvue-lead-capture'),
            'type'    => \Elementor\Controls_Manager::SELECT,
            'default' => 'auto',
            'options' => [
                'auto' => __('Auto (fit content)', 'formvue-lead-capture'),
                'full' => __('Full Width', 'formvue-lead-capture'),
            ],
        ]);
    }

    protected function add_appearance_controls(): void
    {
        $this->add_control('variant', [
            'label'   => __('Variant', 'formvue-lead-capture'),
            'type'    => \Elementor\Controls_Manager::SELECT,
            'default' => 'default',
            'options' => [
                'default' => __('Default', 'formvue-lead-capture'),
                'primary' => __('Primary', 'formvue-lead-capture'),
                'outline' => __('Outline', 'formvue-lead-capture'),
            ],
        ]);

        $this->add_control('glass', [
            'label'        => __('Glass Effect', 'formvue-lead-capture'),
            'type'         => \Elementor\Controls_Manager::SWITCHER,
            'return_value' => 'yes',
            'default'      => '',
        ]);

        $this->add_control('border_radius', [
            'label'   => __('Border Radius', 'formvue-lead-capture'),
            'type'    => \Elementor\Controls_Manager::SLIDER,
            'range'   => ['px' => ['min' => 0, 'max' => 30]],
            'default' => ['size' => 10, 'unit' => 'px'],
        ]);

        $this->add_control('button_color', [
            'label' => __('Button Color', 'formvue-lead-capture'),
            'type'  => \Elementor\Controls_Manager::COLOR,
        ]);

        $this->add_control('button_text_color', [
            'label' => __('Button Text Color', 'formvue-lead-capture'),
            'type'  => \Elementor\Controls_Manager::COLOR,
        ]);

        $this->add_control('logo_color', [
            'label' => __('Logo Background', 'formvue-lead-capture'),
            'type'  => \Elementor\Controls_Manager::COLOR,
        ]);

        $this->add_control('logo_icon_color', [
            'label' => __('Logo Icon Color', 'formvue-lead-capture'),
            'type'  => \Elementor\Controls_Manager::COLOR,
        ]);

        $this->add_control('label_color', [
            'label' => __('Label Color', 'formvue-lead-capture'),
            'type'  => \Elementor\Controls_Manager::COLOR,
        ]);

        $this->add_control('button_border', [
            'label'       => __('Button Border', 'formvue-lead-capture'),
            'type'        => \Elementor\Controls_Manager::TEXT,
            'placeholder' => 'e.g. 1px solid #ccc',
        ]);

        // inputBorder is inline-only.
        if ($this->mode === 'inline') {
            $this->add_control('input_border', [
                'label'       => __('Input Border', 'formvue-lead-capture'),
                'type'        => \Elementor\Controls_Manager::TEXT,
                'placeholder' => 'e.g. 1px solid #ddd',
            ]);
        }
    }

    protected function add_attribution_controls(): void
    {
        $this->add_control('mobile_new_tab', [
            'label'   => __('Mobile: Open in New Tab', 'formvue-lead-capture'),
            'type'    => \Elementor\Controls_Manager::SELECT,
            'default' => '',
            'options' => [
                ''    => __('SDK default', 'formvue-lead-capture'),
                'yes' => __('New tab', 'formvue-lead-capture'),
                'no'  => __('Same tab', 'formvue-lead-capture'),
            ],
        ]);

        $this->add_control('campaign_id', [
            'label' => __('Campaign ID', 'formvue-lead-capture'),
            'type'  => \Elementor\Controls_Manager::TEXT,
        ]);

        $this->add_control('campaign_slug', [
            'label'       => __('Campaign Slug', 'formvue-lead-capture'),
            'type'        => \Elementor\Controls_Manager::TEXT,
            'placeholder' => 'e.g. auto',
        ]);

        foreach (['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'] as $utm) {
            $this->add_control($utm, [
                'label' => strtoupper(str_replace('_', ' ', $utm)),
                'type'  => \Elementor\Controls_Manager::TEXT,
            ]);
        }

        $this->add_control('pass_query_params', [
            'label'   => __('Pass Page Query Params', 'formvue-lead-capture'),
            'type'    => \Elementor\Controls_Manager::SELECT,
            'default' => '',
            'options' => [
                ''    => __('SDK default (on)', 'formvue-lead-capture'),
                'yes' => __('On', 'formvue-lead-capture'),
                'no'  => __('Off', 'formvue-lead-capture'),
            ],
        ]);

        $this->add_control('params', [
            'label'       => __('Extra Params', 'formvue-lead-capture'),
            'type'        => \Elementor\Controls_Manager::TEXT,
            'placeholder' => 'service_type=permanent_architectural_lighting&city=austin',
            'description' => __('A query string that prefills the form. Page query params are merged in first; these values win on a shared key.', 'formvue-lead-capture'),
        ]);
    }

    /**
     * Standard control layout used by every widget: Content section (connection
     * + button content for button modes), Appearance section (button modes), and
     * the Attribution section.
     */
    protected function register_controls(): void
    {
        $this->start_controls_section('content_section', [
            'label' => __('Content', 'formvue-lead-capture'),
            'tab'   => \Elementor\Controls_Manager::TAB_CONTENT,
        ]);
        $this->add_connection_controls();
        if ($this->is_button_mode()) {
            $this->add_button_content_controls();
        }
        $this->end_controls_section();

        if ($this->is_button_mode()) {
            $this->start_controls_section('style_section', [
                'label' => __('Appearance', 'formvue-lead-capture'),
                'tab'   => \Elementor\Controls_Manager::TAB_STYLE,
            ]);
            $this->add_appearance_controls();
            $this->end_controls_section();
        }

        $this->start_controls_section('attribution_section', [
            'label' => __('Attribution & Tracking', 'formvue-lead-capture'),
            'tab'   => \Elementor\Controls_Manager::TAB_CONTENT,
        ]);
        $this->add_attribution_controls();
        $this->end_controls_section();
    }

    protected function render(): void
    {
        $s = $this->get_settings_for_display();
        $atts = [];

        if (!empty($s['form_id'])) {
            $atts['id'] = $s['form_id'];
        }
        if ($this->mode !== 'inline' && !empty($s['embed_id'])) {
            $atts['embed_id'] = $s['embed_id'];
        }
        if (!empty($s['locale'])) {
            $atts['locale'] = $s['locale'];
        }

        if ($this->is_button_mode()) {
            if (!empty($s['button_text'])) {
                $atts['text'] = $s['button_text'];
            }
            if (!empty($s['label_text'])) {
                $atts['label'] = $s['label_text'];
            }
            if (!empty($s['size']) && $s['size'] !== 'md') {
                $atts['size'] = $s['size'];
            }
            if (!empty($s['width']) && $s['width'] !== 'auto') {
                $atts['width'] = $s['width'];
            }
            if (!empty($s['variant']) && $s['variant'] !== 'default') {
                $atts['variant'] = $s['variant'];
            }
            if (($s['glass'] ?? '') === 'yes') {
                $atts['glass'] = '1';
            }
            if (!empty($s['border_radius']['size']) && (int) $s['border_radius']['size'] !== 10) {
                $atts['border_radius'] = (int) $s['border_radius']['size'];
            }
            foreach (['button_color', 'button_text_color', 'logo_color', 'logo_icon_color', 'label_color', 'button_border'] as $key) {
                if (!empty($s[$key])) {
                    $atts[$key] = $s[$key];
                }
            }
            if ($this->mode === 'inline' && !empty($s['input_border'])) {
                $atts['input_border'] = $s['input_border'];
            }
        }

        if (!empty($s['mobile_new_tab'])) {
            $atts['mobile_new_tab'] = $s['mobile_new_tab'];
        }
        if (!empty($s['campaign_id'])) {
            $atts['campaign_id'] = $s['campaign_id'];
        }
        if (!empty($s['campaign_slug'])) {
            $atts['campaign_slug'] = $s['campaign_slug'];
        }
        foreach (['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'] as $utm) {
            if (!empty($s[$utm])) {
                $atts[$utm] = $s[$utm];
            }
        }
        if (!empty($s['pass_query_params'])) {
            $atts['pass_query_params'] = $s['pass_query_params'];
        }
        if (!empty($s['params'])) {
            $atts['params'] = $s['params'];
        }

        // Render through the matching per-mode shortcode. The returned markup is
        // the plugin's own trusted output (a container div plus a core-built
        // inline script in editor/preview); every dynamic value is escaped at
        // construction. wp_kses() would strip the script, so output as-is.
        echo FVLC_Shortcode::render_shortcode_atts($this->mode, $atts); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped
    }
}
