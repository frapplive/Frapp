import {
  anyFilterRow,
  rangeFilterRow,
  type FilterRange,
  type FilterRow,
  type FilterRowOption,
} from "./filter-rows";

/**
 * The Directory's filter rows, built once for both apps (#5739): web's
 * Filter panel and the phone's Filter sheet list the same rows, in the same
 * order, with the same words. Alumni lead with what people look an alumnus
 * up by (#8922): the years they graduated, City, Company, Major, then Role.
 * Everyone else leads with Role.
 *
 * A filter with nothing to offer is left out: a year while no member has
 * one, City while no alumnus has given one, the class while the chapter
 * keeps none, Phone app for a viewer without the chapter's reach.
 */

/** Status's options, the same two on both apps. */
export const DIRECTORY_STATUS_OPTIONS: readonly {
  value: "active" | "pending";
  label: string;
}[] = [
  { value: "active", label: "Active" },
  { value: "pending", label: "Pending" },
];

/** One "any"-able filter: its options, its pick (`null` for any), its setter. */
type AnyFilter = {
  options: readonly FilterRowOption[];
  value: string | null;
  onChange: (value: string | null) => void;
};

export function directoryFilterRows(input: {
  role: AnyFilter;
  year: {
    /** "Class year" for alumni, "Graduating" for everyone else. */
    label: string;
    /** Oldest first. */
    options: readonly FilterRowOption[];
    value: FilterRange;
    /** "Class of 2018 to 2022". */
    chip: (says: string) => string;
    onChange: (patch: Partial<FilterRange>) => void;
  };
  /** Where alumni are now and what they studied; `null` off the Alumni list. */
  alumni: { city: AnyFilter; company: AnyFilter; major: AnyFilter } | null;
  /** The chapter's word for a pledge class ("Pledge class", "Line"). */
  pledgeClass: AnyFilter & { label: string };
  status: Omit<AnyFilter, "options">;
  /** `null` for a viewer the server sends no chapter-wide reach to. */
  phoneReach: (AnyFilter & { label: string }) | null;
  /** A standing's period (#5950); `null` outside a standing. */
  period: {
    options: readonly FilterRowOption[];
    value: string;
    onChange: (value: string) => void;
  } | null;
}): FilterRow[] {
  const { role, year, alumni, pledgeClass, status, phoneReach, period } = input;
  const offered = (row: FilterRow, options: readonly FilterRowOption[]) =>
    options.length > 0 ? [row] : [];
  const roleRow = anyFilterRow({
    key: "role",
    label: "Role",
    anyLabel: "Any role",
    ...role,
  });
  const years = offered(
    rangeFilterRow({ key: "year", anyLabel: "Any year", ...year }),
    year.options,
  );
  // Separate from the graduating year: one pledge class can span several
  // (#3939, #3941).
  const classes = offered(
    anyFilterRow({ key: "class", anyLabel: "Any", ...pledgeClass }),
    pledgeClass.options,
  );
  const lead = alumni
    ? [
        ...years,
        ...offered(
          anyFilterRow({
            key: "city",
            label: "City",
            anyLabel: "Any city",
            ...alumni.city,
          }),
          alumni.city.options,
        ),
        ...offered(
          anyFilterRow({
            key: "company",
            label: "Company",
            anyLabel: "Any company",
            ...alumni.company,
          }),
          alumni.company.options,
        ),
        ...offered(
          anyFilterRow({
            key: "major",
            label: "Major",
            anyLabel: "Any major",
            ...alumni.major,
          }),
          alumni.major.options,
        ),
        roleRow,
        ...classes,
      ]
    : [roleRow, ...classes, ...years];
  return [
    ...lead,
    anyFilterRow({
      key: "status",
      label: "Status",
      anyLabel: "Any status",
      options: DIRECTORY_STATUS_OPTIONS,
      ...status,
    }),
    ...(phoneReach
      ? [anyFilterRow({ key: "phone-reach", anyLabel: "Any", ...phoneReach })]
      : []),
    // A standing ranks over a period, picked under Sort.
    ...(period
      ? [
          {
            key: "period",
            label: "Period",
            options: period.options,
            value: period.value,
            anyValue: period.value,
            onChange: period.onChange,
            isSort: true,
          },
        ]
      : []),
  ];
}
