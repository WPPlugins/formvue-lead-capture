<?php
/**
 * Elementor widget: FormVue Modal.
 */

if (!defined('ABSPATH')) {
    exit;
}

class FVLC_Elementor_Modal extends FVLC_Elementor_Base
{
    protected string $mode = 'modal';

    public function get_name(): string
    {
        return 'fvlc_modal';
    }

    public function get_title(): string
    {
        return __('FormVue Modal', 'formvue-lead-capture');
    }

    public function get_icon(): string
    {
        return 'eicon-lightbox';
    }
}
