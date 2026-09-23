<?php
/**
 * Generic Divi 5 module for one FormVue mode. Registered via the dependency
 * tree in class-formvue-divi.php; the render callback maps the module's
 * attributes to shortcode attributes and delegates to the matching shortcode,
 * mirroring the Elementor widgets.
 */

if (!defined('ABSPATH')) {
    exit;
}

use ET\Builder\Framework\DependencyManagement\Interfaces\DependencyInterface;
use ET\Builder\Packages\ModuleLibrary\ModuleRegistration;
use ET\Builder\Packages\Module\Module;
use ET\Builder\Packages\Module\Options\Element\ElementComponents;
use ET\Builder\FrontEnd\Module\Style;
use ET\Builder\FrontEnd\BlockParser\BlockParserStore;

class FVLC_Divi_Module implements DependencyInterface
{
    /** One of: inline, modal, contact, content. */
    private string $mode;

    public function __construct(string $mode)
    {
        $this->mode = $mode;
    }

    public function load(): void
    {
        $mode = $this->mode;
        $module_json_folder_path = FVLC_PLUGIN_DIR . 'build/divi/modules-json/' . $mode . '/';

        add_action('init', function () use ($mode, $module_json_folder_path) {
            ModuleRegistration::register_module(
                $module_json_folder_path,
                [
                    'render_callback' => function ($attrs, $content, $block, $elements) use ($mode) {
                        return self::render($mode, $attrs, $block, $elements);
                    },
                ]
            );
        });
    }

    /**
     * Read one FormVue option from the module attributes. All options live on
     * the `fv` attribute as subName values (desktop only — no responsive or
     * hover states are declared for them).
     */
    private static function attr(array $attrs, string $key): string
    {
        $values = $attrs['fv']['innerContent']['desktop']['value'] ?? [];

        return is_array($values) && isset($values[$key]) ? (string) $values[$key] : '';
    }

    private static function render(string $mode, array $attrs, $block = null, $elements = null): string
    {
        $s = function (string $key) use ($attrs): string {
            return self::attr($attrs, $key);
        };
        $atts = [];

        if ($s('formId') !== '') {
            $atts['id'] = $s('formId');
        }
        if ($mode !== 'inline' && $s('embedId') !== '') {
            $atts['embed_id'] = $s('embedId');
        }
        if ($s('locale') !== '') {
            $atts['locale'] = $s('locale');
        }

        if (in_array($mode, ['inline', 'modal'], true)) {
            if ($s('text') !== '') {
                $atts['text'] = $s('text');
            }
            if ($s('label') !== '') {
                $atts['label'] = $s('label');
            }
            if ($s('size') !== '' && $s('size') !== 'md') {
                $atts['size'] = $s('size');
            }
            if ($s('width') !== '' && $s('width') !== 'auto') {
                $atts['width'] = $s('width');
            }
            if ($s('variant') !== '' && $s('variant') !== 'default') {
                $atts['variant'] = $s('variant');
            }
            if ($s('glass') === 'on') {
                $atts['glass'] = '1';
            }
            // Range values come with a unit suffix (e.g. "12px").
            if ($s('borderRadius') !== '' && (int) $s('borderRadius') !== 10) {
                $atts['border_radius'] = (int) $s('borderRadius');
            }
            $colors = [
                'buttonColor'     => 'button_color',
                'buttonTextColor' => 'button_text_color',
                'logoColor'       => 'logo_color',
                'logoIconColor'   => 'logo_icon_color',
                'labelColor'      => 'label_color',
                'buttonBorder'    => 'button_border',
            ];
            foreach ($colors as $key => $att) {
                if ($s($key) !== '') {
                    $atts[$att] = $s($key);
                }
            }
            if ($mode === 'inline' && $s('inputBorder') !== '') {
                $atts['input_border'] = $s('inputBorder');
            }
        }

        if ($s('mobileNewTab') !== '') {
            $atts['mobile_new_tab'] = $s('mobileNewTab');
        }
        if ($s('campaignId') !== '') {
            $atts['campaign_id'] = $s('campaignId');
        }
        if ($s('campaignSlug') !== '') {
            $atts['campaign_slug'] = $s('campaignSlug');
        }
        foreach (['utmSource' => 'utm_source', 'utmMedium' => 'utm_medium', 'utmCampaign' => 'utm_campaign', 'utmContent' => 'utm_content', 'utmTerm' => 'utm_term'] as $key => $att) {
            if ($s($key) !== '') {
                $atts[$att] = $s($key);
            }
        }
        if ($s('passQueryParams') !== '') {
            $atts['pass_query_params'] = $s('passQueryParams');
        }
        if ($s('params') !== '') {
            $atts['params'] = $s('params');
        }

        // Same trusted-output rationale as the Elementor widgets: the shortcode
        // escapes every dynamic value at construction.
        $widget = '<div class="formvue_module_host">'
            . FVLC_Shortcode::render_shortcode_atts($mode, $atts)
            . '</div>';

        // Render through Divi's module pipeline so the module gets its order/base
        // classes and stays consistent with the Visual Builder's ModuleContainer.
        // Faithful port of elegantthemes/d5-extension-example-modules; guarded so
        // the widget still renders if Divi's render stack is unavailable.
        if (null === $block || null === $elements || !class_exists(Module::class)) {
            return $widget;
        }

        $parent       = BlockParserStore::get_parent($block->parsed_block['id'], $block->parsed_block['storeInstance']);
        $parent_attrs = $parent->attrs ?? [];

        return Module::render([
            // FE only.
            'orderIndex'          => $block->parsed_block['orderIndex'],
            'storeInstance'       => $block->parsed_block['storeInstance'],

            // VB equivalent.
            'attrs'               => $attrs,
            'elements'            => $elements,
            'id'                  => $block->parsed_block['id'],
            'name'                => $block->block_type->name,
            'moduleCategory'      => $block->block_type->category,
            'classnamesFunction'  => [self::class, 'module_classnames'],
            'stylesComponent'     => [self::class, 'module_styles'],
            'scriptDataComponent' => [self::class, 'module_script_data'],
            'parentAttrs'         => $parent_attrs,
            'parentId'            => $parent->id ?? '',
            'parentName'          => $parent->blockName ?? '',
            'children'            => [
                ElementComponents::component([
                    'attrs'         => $attrs['module']['decoration'] ?? [],
                    'id'            => $block->parsed_block['id'],

                    // FE only.
                    'orderIndex'    => $block->parsed_block['orderIndex'],
                    'storeInstance' => $block->parsed_block['storeInstance'],
                ]),
                $widget,
            ],
        ]);
    }

    /**
     * Module classnames function. The modules declare no text/advanced options,
     * so there is nothing to add beyond Divi's own base/order classes.
     */
    public static function module_classnames($args): void
    {
    }

    /**
     * Module styles component. Registers the module-level style output (empty
     * today — no decoration settings are declared — but keeps the pipeline
     * correct and ready for decoration options).
     */
    public static function module_styles($args): void
    {
        $elements = $args['elements'];

        Style::add([
            'id'            => $args['id'],
            'name'          => $args['name'],
            'orderIndex'    => $args['orderIndex'],
            'storeInstance' => $args['storeInstance'],
            'styles'        => [
                $elements->style([
                    'attrName' => 'module',
                ]),
            ],
        ]);
    }

    /**
     * Module script data component. No interactive Divi options (link, sticky,
     * animation, multi-view) are declared, so no script data is emitted.
     */
    public static function module_script_data($args): void
    {
    }
}
