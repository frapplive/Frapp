/**
 * Throwaway, never merged: the app walks itself, so a slow Mac films each walk
 * in minutes. It presses the app's own buttons and types in its own fields, in
 * whichever has the keyboard: a field that lost it stops the walk. The keys on
 * the keyboard itself are not pressed.
 */
type Press = { label?: string; onPress?: ((event: unknown) => void) | null; held?: boolean; show?: (on: boolean) => void };
type Field = { label?: string; value: string; change: (text: string) => void; submit: () => void; focus: () => void; focused: () => boolean };
type Film = { press: Map<unknown, Press>; fields: Map<unknown, Field> };
type Name = string | RegExp;

export async function drive(walk: string, { film, say, go }: { film: () => Film; say: (what: string) => void; go: (path: string) => void }) {
  const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
  const is = (label: string | undefined, name: Name) =>
    label !== undefined && (typeof name === "string" ? label.replace(/\u00a0/g, " ") === name : name.test(label.replace(/\u00a0/g, " ")));
  const all = <T>(map: Map<unknown, T>) => [...map.values()];
  async function until<T>(what: string, find: () => T | undefined | false, ms = 120_000): Promise<T> {
    const from = Date.now();
    for (;;) {
      const got = find();
      if (got) return got;
      if (Date.now() - from > ms) {
        const { press, fields } = film();
        throw new Error(`LOST: ${what}. Buttons: ${all(press).map((p) => p.label + (p.held ? " (held)" : "")).join(" | ")}. Fields: ${all(fields).map((f) => f.label + (f.focused() ? " (typed in)" : "")).join(" | ")}`);
      }
      await wait(100);
    }
  }
  const button = (name: Name, reads = 1500) =>
    until(`button ${name}`, () => all(film().press).reverse().find((p) => is(p.label, name) && !p.held && p.onPress)).then(async (found) => { await wait(reads); return found; });
  async function press(name: Name, reads?: number) {
    await button(name, reads);
    const it = await button(name, 0);
    say(`press ${it.label}`);
    it.show?.(true);
    await wait(140);
    it.onPress?.({ nativeEvent: {}, preventDefault() {}, stopPropagation() {} });
    it.show?.(false);
  }
  const typedIn = () => all(film().fields).find((f) => f.focused());
  async function field(name: Name, reads = 1500) {
    await until(`${name} has the keyboard`, () => { const f = typedIn(); return f && is(f.label, name) ? f : undefined; });
    say(`typing in ${name}`);
    await wait(reads);
  }
  async function tapField(name: Name) {
    const it = await until(`field ${name}`, () => all(film().fields).reverse().find((f) => is(f.label, name)));
    say(`tap field ${it.label}`);
    it.focus();
    await field(name);
  }
  async function type(words: string) {
    let text = typedIn()?.value ?? "";
    for (const letter of words) {
      const f = typedIn();
      if (!f) throw new Error(`LOST: the keyboard, while typing ${words}`);
      f.change((text += letter));
      await wait(110);
    }
    say(`typed ${words}`);
    await wait(900);
  }
  async function erase() {
    for (let text = typedIn()?.value ?? ""; text; ) {
      typedIn()?.change((text = text.slice(0, -1)));
      await wait(70);
    }
    await wait(300);
  }
  async function key() {
    say("the keyboard's own key");
    typedIn()?.submit();
    await wait(1800);
  }
  const code = "6-digit code";
  async function email(address: string) {
    await field("Email");
    await type(address);
    await press("Send code", 300);
    await field(code, 2000);
  }

  const walks: Record<string, () => Promise<void>> = {
    async member() {
      await button("Continue with email", 6000);
      await press("Continue with email", 0);
      await email("rusty.film@example.com");
      await type("222222");
      await until("the app", () => !all(film().fields).some((f) => is(f.label, code)));
      await wait(15_000);
    },
    async invite() {
      await button("Continue with email", 3000);
      go("/join?token=filminvite0000000000000000000000");
      say("the invite is opened");
      await wait(9000);
      await press("Continue with email", 0);
      await email("rusty.film@example.com");
      await type("222222");
      await until("the name step", () => all(film().fields).some((f) => is(f.label, "First name")));
      await wait(4500);
      await tapField("First name");
      await type("Rusty3");
      await key();
      await field("Last name", 1800);
      await type("Langley");
      await key();
      await wait(2000);
      await tapField(/^First name/);
      await erase();
      await type("Rusty");
      await press(/^Join/, 800);
      await press("Not now", 4500);
      await wait(15_000);
    },
    async new() {
      await button("Continue with email", 6000);
      await press("Continue with email", 0);
      await field("Email");
      await press("Have a password?");
      await until("the password step", () => all(film().fields).some((f) => is(f.label, "Password")));
      await wait(2500);
      await press("Back");
      await until("the email step", () => !all(film().fields).some((f) => is(f.label, "Password")));
      await email("casey.film@example.com");
      await type("111111");
      await field(/Wrong or expired/, 2200);
      await type("222222");
      await press("I have an invite link", 5000);
      await field("Invite link");
      await type("hello");
      await press("Open", 300);
      await field(/That isn't/, 2200);
      await press("Back");
      await button("I have an invite link", 2000);
      await tapField("Find your chapter");
      await type("cyprus");
      await button(/Omega|Kappa|Set up/, 3000);
      await erase();
      await type("Zeta Beta Zeta");
      await press('Add "Zeta Beta Zeta"', 2200);
      await field("Organization");
      await press("Next", 600);
      await field(/^Chapter/);
      await type("Epsilon Chi");
      await press("Next", 300);
      await field("School");
      await type("cyprus");
      await press(/^Cyprus-Rhodes University/, 1800);
      await press("Sorority", 3500);
      await press("Continue", 5000);
      await until("the name step", () => all(film().fields).some((f) => is(f.label, "First name")));
      await wait(3000);
      await tapField("First name");
      await type("Casey3");
      await key();
      await field("Last name");
      await type("Cartwright3");
      await key();
      await wait(2000);
      await tapField(/^First name/);
      await erase();
      await type("Casey");
      await key();
      await field(/^Last name/);
      await erase();
      await type("Cartwright");
      await press(/^Set up/, 800);
      await press("Invite members", 5000);
      await until("the message", () => all(film().fields).some((f) => is(f.label, "Message")));
      await wait(4000);
      await tapField("Message");
      await type(" See you there");
      await wait(3000);
    },
  };
  try {
    const go_ = walks[walk];
    if (!go_) throw new Error(`LOST: no walk called ${walk}`);
    say(`START ${walk}`);
    // A slow Mac can take a minute to show what the app has already drawn.
    await until("the house is drawn", () => (globalThis as any).__houseDrawn === true, 240_000);
    say("the house is drawn");
    await go_();
    say("THE END");
  } catch (error) {
    say(String((error as Error).message));
    say("THE END, STOPPED");
  }
}
