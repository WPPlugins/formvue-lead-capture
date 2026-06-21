<?php
/**
 * Elementor widget: FormVue Inline Button.
 */

if (!defined('ABSPATH')) {
    exit;
}

class FVLC_Elementor_Inline extends FVLC_Elementor_Base
{
    protected string $mode = 'inline';

    public function get_name(): string
    {
        return 'fvlc_inline';
    }

    public function get_title(): string
    {
        return __('FormVue Inline Button', 'formvue-lead-capture');
    }

    public function get_icon(): string
    {
        return 'eicon-button';
    }
}
