"use client";

import type { Ref } from "react";
import { webLook } from "../look/web";
import { PaperField } from "../paper-field/paper-field.web";
import type { FormTitleLook } from "./form-title.look";
import type { FormTitleProps } from "./form-title.model";

const uiClass = webLook<FormTitleLook>("form-title");

export function FormTitle({
  display = false,
  placeholder,
  ...field
}: FormTitleProps & { ref?: Ref<HTMLTextAreaElement> }) {
  return (
    <PaperField
      {...field}
      placeholder={placeholder ?? field.label}
      on="page"
      at={uiClass(
        "title",
        { size: display ? "display" : undefined },
        "fr:shrink-0",
      )}
    />
  );
}
