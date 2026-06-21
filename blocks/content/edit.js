import { useBlockProps, InspectorControls } from "@wordpress/block-editor";
import { buildBaseOptions, defaults } from "../shared/sdk.js";
import { Preview, ConnectionPanel, AttributionPanel } from "../shared/components.js";

const MODE = "content";

export default function Edit({ attributes, setAttributes }) {
  const blockProps = useBlockProps();

  const ready = !!(attributes.formId || defaults.form_id);
  const options = buildBaseOptions(MODE, attributes);

  return (
    <>
      <InspectorControls>
        <ConnectionPanel attributes={attributes} setAttributes={setAttributes} showEmbedId={true} />
        <AttributionPanel attributes={attributes} setAttributes={setAttributes} />
      </InspectorControls>

      <div {...blockProps}>
        <Preview mode={MODE} options={options} ready={ready} />
      </div>
    </>
  );
}
