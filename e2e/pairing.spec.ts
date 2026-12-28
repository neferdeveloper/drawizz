import { expect, test, type Browser, type Page } from '@playwright/test';

/**
 * Two devices on one desk. The native sync server is replaced by a small stand-in with the
 * same commands, so this covers everything the user sees; the network side has Rust tests.
 */
type Args = Record<string, string>;

function wifi() {
  const host = {
    /** Off stands for a closed app or a lost network. */
    reachable: true,
    /** How long the board list takes once the devices are connected. */
    delay: 0,
    lists: 0,
    code: '',
    codeActive: false,
    connected: false,
    payload: '',
    boards: '',
    peer: null as string | null,
    incoming: [] as string[],
    appends: [] as string[],
  };
  const paired = ({ code }: Args) => {
    if (!host.reachable) throw 'unreachable';
    if (!host.code || code !== host.code || (!host.codeActive && !host.connected)) throw 'bad-code';
    host.codeActive = false;
    host.connected = true;
  };
  const as = (device: string) => async (command: string, args: Args) => {
    if (command === 'sync_start') {
      if ((args.trustedNetwork as unknown) !== true) throw 'untrusted-network';
      Object.assign(host, { code: '482913', codeActive: true, connected: false, payload: args.payload, boards: args.boards });
      return { port: 51234, code: host.code, ips: ['192.168.1.2'] };
    }
    if (command === 'sync_stop') Object.assign(host, { code: '', codeActive: false, connected: false });
    if (command === 'sync_code_active') return host.codeActive;
    if (command === 'sync_disconnect') host.connected = false;
    if (command === 'sync_set_payload') host.payload = args.payload!;
    if (command === 'sync_set_boards') host.boards = args.boards!;
    if (command === 'sync_poll')
      return { incoming: host.incoming.splice(0), appends: host.appends.splice(0), peer: host.peer };
    if (command === 'sync_discover')
      return host.codeActive ? [{ address: '192.168.1.2:51234', name: 'Desk PC' }] : [];
    if (/^sync_(list_boards|pull|push|append)$/.test(command)) {
      if ((args.trustedNetwork as unknown) !== true) throw 'untrusted-network';
      paired(args);
      host.peer = device;
      if (command === 'sync_list_boards' && host.lists++ > 0)
        await new Promise((done) => setTimeout(done, host.delay));
      if (command === 'sync_list_boards')
        return JSON.stringify({ ...JSON.parse(host.boards), device: 'Desk PC' });
      if (command === 'sync_pull') return host.payload;
      (command === 'sync_push' ? host.incoming : host.appends).push(args.payload!);
    }
    return null;
  };
  return { host, as };
}

async function device(
  browser: Browser,
  native: (command: string, args: Args) => Promise<unknown>,
): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.exposeFunction('__native', async (command: string, args: Args) => {
    try {
      return { value: await native(command, args) };
    } catch (error) {
      return { error };
    }
  });
  await page.addInitScript(() => {
    const shell = window as unknown as Record<string, unknown> & {
      __native: (c: string, a: unknown) => Promise<{ value?: unknown; error?: unknown }>;
    };
    shell.__TAURI_INTERNALS__ = {
      transformCallback: () => 1,
      metadata: { currentWebview: { label: 'main' }, currentWindow: { label: 'main' } },
      invoke: async (command: string, args: unknown) => {
        if (command.startsWith('plugin:')) return 1;
        const { value, error } = await shell.__native(command, args);
        if (error) throw error;
        return value;
      },
    };
    shell.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => undefined };
  });
  await page.goto('/');
  await expect(page.locator('.board-title-text')).toBeVisible();
  return page;
}

async function newBoard(page: Page, name: string) {
  await page.getByRole('button', { name: /^Boards/ }).click();
  await page.getByRole('button', { name: 'New board', exact: true }).click();
  await page.locator('.board-title-button').click();
  await page.locator('.board-title-input').fill(name);
  await page.keyboard.press('Enter');
  await expect(page.locator('.board-title-text')).toHaveText(name);
}

async function openSync(page: Page, tab: string) {
  await page.locator('.studio-more').click();
  await page.getByRole('menuitem', { name: 'Sync' }).click();
  await page.getByRole('tab', { name: tab }).click();
  await page.getByRole('checkbox', { name: /private, trusted network/i }).check();
}

const inbox = (page: Page) => page.locator('.sync-inbox li');

/** Opens the window on both; the tablet may be first, the PC turns up in its list by itself. */
async function twoDevices(browser: Browser) {
  const network = wifi();
  const [pc, tablet] = await Promise.all([
    device(browser, network.as('PC')),
    device(browser, network.as('Tablet')),
  ]);
  await newBoard(tablet, 'Physics notes');
  await tablet.keyboard.press('r');
  await tablet.mouse.move(500, 300);
  await tablet.mouse.down();
  await tablet.mouse.move(650, 420, { steps: 4 });
  await tablet.mouse.up();
  await openSync(tablet, 'Enter code');
  await expect(tablet.locator('.sync-searching')).toBeVisible();
  await openSync(pc, 'Show code');
  await pc.getByRole('button', { name: 'Show the code' }).click();
  await expect(pc.locator('.sync-code')).toHaveText('482913');
  await expect(tablet.locator('.sync-device')).toContainText('Desk PC');
  return { network, pc, tablet, code: tablet.getByRole('textbox', { name: 'Pairing code' }) };
}

test('a board sent from the tablet is announced on the PC while pairing is still open', async ({
  browser,
}) => {
  const { pc, tablet, code } = await twoDevices(browser);
  await code.pressSequentially('111111');
  await expect(tablet.getByRole('alert')).toContainText('code is wrong');
  await code.fill('');
  await code.pressSequentially('482913');
  await expect(tablet.locator('.sync-linked')).toContainText('Connected to Desk PC');
  await expect(pc.locator('.sync-state')).toHaveText('Tablet is connected');

  // One sentence says what goes where, and the open board is already chosen.
  const card = tablet.locator('.sync-card').first();
  const send = card.getByRole('button', { name: 'Send “Physics notes”' });
  await expect(card.locator('select').first()).toHaveText(/Physics notes \(open\)/);
  await expect(card).toContainText('It opens as a new board on Desk PC.');
  await send.click();
  await expect(card.getByRole('status')).toHaveText('“Physics notes” was sent to Desk PC.');

  await expect(pc.locator('.toast-success')).toHaveText(/“Physics notes” arrived/);
  await expect(pc.locator('.toast-success')).toBeInViewport();
  await expect(inbox(pc)).toHaveCount(1);
  await expect(card).toContainText('already the same on Desk PC');

  // Into an existing board instead, and straight on to a full sync: the tablet must end up
  // with what it just added over there.
  await card.locator('select').nth(1).selectOption({ label: 'Physics notes' });
  await send.click();
  await tablet.getByRole('button', { name: 'Sync everything' }).click();
  await expect(tablet.locator('.sync-done').last()).toContainText(/\d updated/);
  await expect(tablet.locator('#board-ink > *')).toHaveCount(2);
  await expect(inbox(pc)).toHaveCount(3);
  await expect(inbox(pc).nth(1)).toContainText('was added to “Physics notes”');

  await inbox(pc).last().getByRole('button', { name: 'Open' }).click();
  await expect(pc.locator('.board-title-text')).toHaveText('Physics notes');
  await expect(pc.locator('#board-ink > *')).toHaveCount(2);
});

test('the boards of the PC are there at once, and new ones follow', async ({ browser }) => {
  const { network, pc, tablet, code } = await twoDevices(browser);
  // Whatever is asked for later may take its time: connecting already brought the list.
  network.host.delay = 1500;
  await code.pressSequentially('482913');
  const state = tablet.locator('.sync-state');
  const theirs = tablet.locator('.sync-card select').nth(1);
  await expect(state).toContainText('Connected to Desk PC');
  expect(await theirs.locator('option').count()).toBeGreaterThan(1);
  network.host.delay = 0;

  await pc.getByRole('button', { name: 'Close', exact: true }).click();
  await newBoard(pc, 'Shopping list');
  await expect(theirs).toContainText('Shopping list');

  // Closing the window does not end the connection, so the code is typed only once.
  await tablet.getByRole('button', { name: 'Close', exact: true }).click();
  await openSync(tablet, 'Enter code');
  await expect(state).toContainText('Connected to Desk PC');
});

test('a lost or ended connection is not passed off as a working one', async ({ browser }) => {
  const { network, pc, tablet, code } = await twoDevices(browser);
  await code.pressSequentially('482913');
  const state = tablet.locator('.sync-state');
  await expect(state).toContainText('Connected to Desk PC');

  // When the PC is gone the tablet says so, and carries on once it is back.
  network.host.reachable = false;
  await expect(state).toContainText('Desk PC is not answering');
  network.host.reachable = true;
  await expect(state).toContainText('Connected to Desk PC');

  // Pairing that was ended over there needs its new code.
  await pc.getByRole('button', { name: 'Stop pairing' }).click();
  await expect(tablet.getByRole('alert')).toContainText('code is wrong');
  await expect(code).toBeVisible();
});
