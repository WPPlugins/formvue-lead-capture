import { useBlockProps, InspectorControls } from "@wordpress/block-editor";
import { buildBaseOptions, applyButtonAppearance, defaults } from "../shared/sdk.js";
import {
  Preview,
  ConnectionPanel,
  ButtonContentControls,
  StylePanel,
  AttributionPanel,
} from "../shared/components.js";
import { PanelBody } from "@wordpress/components";
import { __ } from "@wordpress/i18n";

const MODE = "modal";

export default function Edit({ attributes, setAttributes }) {
  const blockProps = useBlockProps();

  const ready = !!(attributes.formId || defaults.form_id);
  const options = applyButtonAppearance(MODE, attributes, buildBaseOptions(MODE, attributes));

  return (
    <>
      <InspectorControls>
        <ConnectionPanel attributes={attributes} setAttributes={setAttributes} showEmbedId={true} />
        <PanelBody title={__("Button", "formvue-lead-capture")} initialOpen={false}>
          <ButtonContentControls attributes={attributes} setAttributes={setAttributes} />
        </PanelBody>
        <StylePanel attributes={attributes} setAttributes={setAttributes} showInputBorder={false} />
        <AttributionPanel attributes={attributes} setAttributes={setAttributes} />
      </InspectorControls>

      <div {...blockProps}>
        <Preview mode={MODE} options={options} ready={ready} />
      </div>
    </>
  );
}
