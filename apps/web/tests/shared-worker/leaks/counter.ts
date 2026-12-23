/** How often this has been called since the module was loaded. */
let calls = 0;
export const call = () => ++calls;
