<?php
/**
 * Elementor widget: FormVue Contact Form.
 */

if (!defined('ABSPATH')) {
    exit;
}

class FVLC_Elementor_Contact extends FVLC_Elementor_Base
{
    protected string $mode = 'contact';

    public function get_name(): string
    {
        return 'fvlc_contact';
    }

    public function get_title(): string
    {
        return __('FormVue Contact Form', 'formvue-lead-capture');
    }

    public function get_icon(): string
    {
        return 'eicon-form-horizontal';
    }
}
