import { registerBlockType } from "@wordpress/blocks";
import metadata from "./block.json";
import Edit from "./edit.js";
import { nullSave } from "../shared/components.js";

registerBlockType(metadata.name, {
  edit: Edit,
  save: nullSave,
});
