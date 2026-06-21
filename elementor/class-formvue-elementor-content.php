<?php
/**
 * Elementor widget: FormVue Content (coupon flow).
 */

if (!defined('ABSPATH')) {
    exit;
}

class FVLC_Elementor_Content extends FVLC_Elementor_Base
{
    protected string $mode = 'content';

    public function get_name(): string
    {
        return 'fvlc_content';
    }

    public function get_title(): string
    {
        return __('FormVue Content', 'formvue-lead-capture');
    }

    public function get_icon(): string
    {
        return 'eicon-product-price';
    }
}
