import type { SVGProps } from 'react'

/*
 * Google Material Symbols, Rounded, weight 400 (@material-symbols/svg-400 0.49.0, Apache License 2.0).
 * Paths are inlined so the app needs no icon font or network request. Add more from the same package.
 */
const paths = {
  add: 'M450-450H230q-12.75 0-21.37-8.68-8.63-8.67-8.63-21.5 0-12.82 8.63-21.32 8.62-8.5 21.37-8.5h220v-220q0-12.75 8.68-21.38 8.67-8.62 21.5-8.62 12.82 0 21.32 8.62 8.5 8.63 8.5 21.38v220h220q12.75 0 21.38 8.68 8.62 8.67 8.62 21.5 0 12.82-8.62 21.32-8.63 8.5-21.38 8.5H510v220q0 12.75-8.68 21.37-8.67 8.63-21.5 8.63-12.82 0-21.32-8.63-8.5-8.62-8.5-21.37v-220Z',
  search: 'M378-329q-108.16 0-183.08-75Q120-479 120-585t75-181q75-75 181.5-75t181 75Q632-691 632-584.85 632-542 618-502q-14 40-42 75l242 240q9 8.56 9 21.78T818-143q-9 9-22.22 9-13.22 0-21.78-9L533-384q-30 26-69.96 40.5Q423.08-329 378-329Zm-1-60q81.25 0 138.13-57.5Q572-504 572-585t-56.87-138.5Q458.25-781 377-781q-82.08 0-139.54 57.5Q180-666 180-585t57.46 138.5Q294.92-389 377-389Z',
  check: 'm378-332 363-363q9-9 21.5-9t21.5 9q9 9 9 21.5t-9 21.5L399-267q-9 9-21 9t-21-9L175-449q-9-9-8.5-21.5T176-492q9-9 21.5-9t21.5 9l159 160Z',
  // filled (-fill) shapes, for the sidebar destinations
  event: 'M528-248.18q-28-28.19-28-69Q500-358 528.18-386q28.19-28 69-28Q638-414 666-385.82q28 28.19 28 69Q694-276 665.82-248q-28.19 28-69 28Q556-220 528-248.18ZM180-80q-24 0-42-18t-18-42v-620q0-24 18-42t42-18h65v-28q0-13.6 9-22.8 9-9.2 23.02-9.2t23.5 9.2Q310-861.6 310-848v28h340v-28q0-13.6 9-22.8 9-9.2 23.02-9.2t23.5 9.2Q715-861.6 715-848v28h65q24 0 42 18t18 42v620q0 24-18 42t-42 18H180Zm0-60h600v-430H180v430Z',
  forum: 'M850-123q-5 0-10.5-2t-10.5-7L721-240H300q-25 0-42.5-17.5T240-300v-80h440q25 0 42.5-17.5T740-440v-280h80q25 0 42.5 17.5T880-660v507q0 14-9.5 22t-20.5 8ZM110-322q-11 0-20.5-8T80-352v-468q0-25 17.5-42.5T140-880h480q25 0 42.5 17.5T680-820v320q0 25-17.5 42.5T620-440H240L131-331q-5 5-10.5 7t-10.5 2Z',
  view_week: 'M141-160q-26 0-43-17t-17-43v-520q0-26 17-43t43-17h110q26 0 43 17t17 43v520q0 26-17 43t-43 17H141Zm290 0q-26 0-43-17t-17-43v-520q0-26 17-43t43-17h99q26 0 43 17t17 43v520q0 26-17 43t-43 17h-99Zm279 0q-26 0-43-17t-17-43v-520q0-26 17-43t43-17h110q26 0 43 17t17 43v520q0 26-17 43t-43 17H710Z',
} as const

export type SymbolName = keyof typeof paths

export function MaterialSymbol({ name, size = 20, ...props }: { name: SymbolName; size?: number } & Omit<SVGProps<SVGSVGElement>, 'name'>) {
  return <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -960 960 960" width={size} height={size} fill="currentColor" aria-hidden="true" focusable="false" {...props}>
    <path d={paths[name]} />
  </svg>
}

/** A Material Symbol shaped like this app's icon components ({ size }), for drop-in use */
export const symbolIcon = (name: SymbolName) => {
  const Icon = (props: { size?: number } & Omit<SVGProps<SVGSVGElement>, 'name'>) => <MaterialSymbol {...props} name={name} />
  Icon.displayName = `Symbol(${name})`
  return Icon
}
