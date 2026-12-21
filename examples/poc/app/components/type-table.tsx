/** @jsxImportSource hono/jsx */
import type { Child } from "hono/jsx";
import { css } from "hono/css";
import { componentClass as html } from "honoxpress";

const typeTableStyles = css`
  :-hono-global {
    @layer honoxpress {
      @layer tokens, base, prose, layout, components;
      @layer components {
        .hx-type-table {
          margin-block: var(--docs-block-gap);
          border: 1px solid var(--docs-line);
          border-radius: var(--docs-radius);
          background: var(--docs-panel);
          color: var(--docs-text);
          font-size: var(--docs-ui-size);
        }
        .hx-type-table :where(table) {
          width: 100%;
          border-collapse: collapse;
          table-layout: fixed;
          margin: 0;
        }
        .hx-type-table :where(caption) {
          padding: var(--docs-space-3) var(--docs-panel-padding);
          text-align: start;
          font-weight: var(--docs-weight-heading);
          border-block-end: 1px solid var(--docs-line);
        }
        .hx-type-table :where(th),
        .hx-type-table :where(td) {
          padding: var(--docs-space-3) var(--docs-panel-padding);
          border: 0;
          border-block-end: 1px solid var(--docs-line);
          text-align: start;
          vertical-align: top;
          overflow-wrap: anywhere;
        }
        .hx-type-table :where(th:first-child) {
          width: 32%;
        }
        .hx-type-table :where(thead) {
          background: var(--docs-surface);
          font-size: var(--docs-text-xs);
          color: var(--docs-muted);
        }
        .hx-type-table :where(tbody) :where(tr:last-child) > * {
          border-block-end: 0;
        }
        .hx-type-table :where(code) {
          font-size: var(--docs-code-size);
          background: var(--docs-surface);
          border: 1px solid var(--docs-line);
          border-radius: var(--docs-control-radius);
          padding: var(--docs-inline-code-padding);
          color: var(--docs-text);
          white-space: normal;
        }
        .hx-type-table :where(.hx-property-type) {
          color: var(--docs-info);
        }
        .hx-property-status {
          display: block;
          margin-block-start: var(--docs-space-1);
          font-size: var(--docs-text-xs);
          font-weight: var(--docs-weight-body);
          color: var(--docs-muted);
        }
        .hx-property-description {
          margin-block-start: var(--docs-space-2);
        }
        .hx-property-description > :where(:first-child) {
          margin-block-start: 0;
        }
        .hx-property-description > :where(:last-child) {
          margin-block-end: 0;
        }
        .hx-type-table :where(.hx-property-default) {
          margin: var(--docs-space-2) 0 0;
          font-size: var(--docs-text-xs);
          color: var(--docs-muted);
        }
        .hx-type-table-empty {
          margin-block: var(--docs-block-gap);
          color: var(--docs-muted);
        }
        @media (max-width: 760px) {
          .hx-type-table :where(th),
          .hx-type-table :where(td) {
            padding-inline: var(--docs-space-3);
          }
        }
        @media (max-width: 480px) {
          .hx-type-table :where(th:first-child) {
            width: 8.5rem;
          }
        }
      }
    }
  }
`;

export type TypeProperty = {
  name: string;
  type: string;
  description?: Child;
  required?: boolean;
  defaultValue?: string;
  deprecated?: boolean;
};

/** A semantic two-column table keeps long types readable on narrow screens. */
export function TypeTable({
  properties,
  caption = "Properties",
  emptyLabel = "No properties.",
}: {
  properties: readonly TypeProperty[];
  caption?: string;
  emptyLabel?: string;
}) {
  if (!properties.length)
    return (
      <div class={html`${typeTableStyles}hx-type-table-empty`}>
        <p>{caption}</p>
        <p>{emptyLabel}</p>
      </div>
    );
  return (
    <div class={html`${typeTableStyles}hx-type-table`}>
      <table>
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Property</th>
            <th scope="col">Type and description</th>
          </tr>
        </thead>
        <tbody>
          {properties.map((property) => (
            <tr>
              <th scope="row">
                <code>{property.name}</code>
                <span class="hx-property-status">
                  {property.required ? "Required" : "Optional"}
                  {property.deprecated ? " · Deprecated" : ""}
                </span>
              </th>
              <td>
                <code class="hx-property-type">{property.type}</code>
                {property.description ? (
                  <div class="hx-property-description">{property.description}</div>
                ) : null}
                {property.defaultValue !== undefined ? (
                  <p class="hx-property-default">
                    Default: <code>{property.defaultValue}</code>
                  </p>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
