import { phoneLook } from "../look/phone";
import { PaperField } from "../paper-field/paper-field.phone";
import { formTitleLook } from "./form-title.look";
import type { FormTitleProps } from "./form-title.model";

const ui = phoneLook(formTitleLook);

/**
 * The cursor starts here only on a blank new form (`autoFocus`): a form
 * opened to change one thing opens on that thing.
 */
export function FormTitle({
  display = false,
  placeholder,
  ...field
}: FormTitleProps & { autoFocus?: boolean }) {
  return (
    <PaperField
      {...field}
      placeholder={placeholder ?? field.label}
      on="page"
      role={display ? "displaySmall" : "title"}
      at={ui("title", { size: display ? "display" : undefined })}
    />
  );
}
