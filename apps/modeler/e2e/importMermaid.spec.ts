/** In a real browser: Mermaid text pasted in the File menu becomes diagrams of the model. */
import { test, expect } from './fixtures';
import type { Page } from '@playwright/test';

type Api = {
  loadArchitecture: (p: unknown, m: unknown, f: string) => void;
  projectDump: (collection: string) => Record<string, { name: string; represents?: string }>;
  stageTexts: () => string[];
};
const at = { createdAt: 1, updatedAt: 1 };

async function open(page: Page) {
  await page.goto('/__e2e');
  await page.waitForFunction(() => !!window.__libreumlE2E);
  await page.evaluate((at) => {
    const model = {
      id: 'm', name: 'M', version: '1.0.0', packages: {}, interfaces: {}, enums: {}, dataTypes: {},
      attributes: {}, operations: {}, actors: {}, useCases: {}, activityNodes: {}, objectInstances: {},
      components: {}, nodes: {}, artifacts: {}, relations: {}, ...at,
      classes: { shop: { id: 'shop', kind: 'CLASS', name: 'Shop', attributeIds: [], operationIds: [] } },
    };
    const file = {
      id: 'd', name: 'D', parentId: null, type: 'FILE', extension: '.luml', diagramType: 'CLASS_DIAGRAM', isExternal: false, standalone: false, ...at,
      content: { diagramId: 'd', nodes: [{ id: 'vn', elementId: 'shop', x: 200, y: 120 }], edges: [] },
    };
    (window.__libreumlE2E as unknown as Api).loadArchitecture({ id: 'p', projectName: 'P', version: '1.0.0', domainModelId: 'm', nodes: { d: file }, ...at }, model, 'd');
  }, at);
  await page.getByRole('button', { name: 'No thanks' }).click({ timeout: 3000 }).catch(() => {});
}

async function paste(page: Page, text: string) {
  await page.getByRole('button', { name: 'File', exact: true }).click();
  await page.getByText('Import Mermaid…').click();
  await page.getByRole('textbox', { name: 'Mermaid text' }).fill(text);
}
const dump = (page: Page, collection: string) =>
  page.evaluate((c) => (window.__libreumlE2E as unknown as Api).projectDump(c), collection);
/** Everything drawn is inside the canvas: the diagram arrives shown whole. */
const allInView = (page: Page) => page.evaluate(() => {
  const konva = (window as unknown as { Konva: { stages: { width(): number; height(): number; find(s: string): { getClientRect(): { x: number; y: number; width: number; height: number } }[] }[] } }).Konva;
  const stage = konva.stages[0];
  const rects = stage.find('Text').map((t) => t.getClientRect());
  return rects.length > 0 && rects.every((r) => r.x >= -1 && r.y >= -1 && r.x + r.width <= stage.width() + 1 && r.y + r.height <= stage.height() + 1);
});
const texts = (page: Page) => page.evaluate(() => (window.__libreumlE2E as unknown as Api).stageTexts().join('|'));

const SEQUENCE = `Here is the flow:
\`\`\`mermaid
---
title: Checkout
---
sequenceDiagram
  autonumber
  actor Customer
  participant Web as Web app
  participant Shop
  participant Pay as Payment gateway
  Customer->>+Web: confirm the cart
  Web->>+Shop: placeOrder(cart)
  Note right of Shop: Stock is reserved<br/>for ten minutes
  loop up to three times
    Shop->>+Pay: charge(total, card)
    alt accepted
      Pay-->>Shop: receipt
    else rejected
      Pay-->>-Shop: reason
    end
  end
  Shop->>Shop: write the order down
  Shop-->>-Web: order number
  Web-->>-Customer: thank you page
  Shop-)Mailer: orderPlaced
\`\`\``;

test('a sequence diagram out of an AI answer', async ({ page }) => {
  await open(page);
  await paste(page, SEQUENCE);
  await expect(page.getByText('Found: sequence diagram')).toBeVisible();
  await page.screenshot({ path: 'test-results/shots/mermaid-dialog.png' });
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(() => texts(page)).toContain('Payment gateway');
  const lifelines = Object.values(await dump(page, 'lifelines'));
  expect(lifelines.find((l) => l.name === 'Shop')?.represents).toBe('shop');
  await page.getByRole('button', { name: 'Maybe later' }).click();
  await expect.poll(() => allInView(page)).toBe(true);
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/shots/mermaid-sequence.png' });
});

test('a class diagram, with what was left out', async ({ page }) => {
  await open(page);
  await paste(page, `classDiagram
  direction TB
  class Shop {
    -orders: List~Order~
    +placeOrder(cart: Cart) Order
  }
  class Order {
    +UUID id
    +Money total
    +Status status
    +pay(method: PaymentMethod) Receipt
  }
  class Status {
    <<enumeration>>
    OPEN
    PAID
  }
  class PaymentMethod { <<interface>> +charge(Money) Receipt }
  class Card
  class Transfer
  PaymentMethod <|.. Card
  PaymentMethod <|.. Transfer
  Shop "1" o-- "0..*" Order : keeps
  Order *-- "1..n" OrderLine : has
  Order --> Status
  Order ..> PaymentMethod : uses
  note for Order "Paid orders never change"
  style Order fill:#f9f`);
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByText('Mermaid styling is not imported.')).toBeVisible();
  await page.screenshot({ path: 'test-results/shots/mermaid-report.png' });
  await page.getByRole('button', { name: 'Close' }).last().click();
  const classes = Object.values(await dump(page, 'classes'));
  expect(classes.filter((c) => c.name === 'Shop')).toHaveLength(1);
  await expect.poll(() => texts(page)).toContain('OrderLine');
  await expect.poll(() => allInView(page)).toBe(true);
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'test-results/shots/mermaid-class.png' });
});

test('a text without a diagram says so', async ({ page }) => {
  await open(page);
  await paste(page, 'flowchart TD\n a --> b');
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('flowchart');
});
