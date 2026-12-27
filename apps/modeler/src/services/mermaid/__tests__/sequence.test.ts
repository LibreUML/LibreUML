import { describe, expect, it } from 'vitest';
import { readMermaid } from '../source';
import { readSequence } from '../sequence';
import { readClasses } from '../classes';

const read = (text: string) => readSequence(readMermaid(text)[0]);
const messages = (d: ReturnType<typeof read>) => Object.values(d.model.messages!)
  .sort((a, b) => a.sequenceNumber - b.sequenceNumber)
  .map((m) => [d.model.lifelines![m.sourceLifelineId].name, m.messageKind, d.model.lifelines![m.targetLifelineId].name, m.name]);

describe('reading a Mermaid sequence diagram', () => {
  it('reads participants, calls and answers, in order', () => {
    const d = read(`sequenceDiagram
      actor U as User
      participant my-api as Orders API
      U->>+my-api: POST /orders
      my-api->>DB: insert
      DB-->>my-api: ok
      my-api-->>-U: 201 Created
      my-api-)Mailer: send receipt`);
    expect(messages(d)).toEqual([
      ['User', 'SYNC', 'Orders API', 'POST /orders'],
      ['Orders API', 'SYNC', 'DB', 'insert'],
      ['DB', 'REPLY', 'Orders API', 'ok'],
      ['Orders API', 'REPLY', 'User', '201 Created'],
      ['Orders API', 'ASYNC', 'Mailer', 'send receipt'],
    ]);
    expect(Object.values(d.model.lifelines!).map((l) => [l.name, l.participantKind])).toEqual([
      ['User', 'ACTOR'], ['Orders API', 'ANONYMOUS'], ['DB', 'ANONYMOUS'], ['Mailer', 'ANONYMOUS'],
    ]);
    const answer = Object.values(d.model.messages!).find((m) => m.name === 'ok')!;
    expect(d.model.messages![answer.inReplyTo!].name).toBe('insert');
    expect(d.skipped).toEqual([]);
    const xs = d.view.nodes.map((n) => n.x);
    expect([...xs].sort((a, b) => a - b)).toEqual(xs);
  });

  it('tells a hyphen in a name from an arrow', () => {
    expect(messages(read('sequenceDiagram\nparticipant my\nparticipant my-xray\nA->>my-xray: scan\nmy-xray-->>A: image'))).toEqual([
      ['A', 'SYNC', 'my-xray', 'scan'], ['my-xray', 'REPLY', 'A', 'image'],
    ]);
  });

  it('nests blocks, with their guards and lifelines', () => {
    const d = read(`sequenceDiagram
      A->>B: start
      loop every item
        alt in stock
          B->>C: reserve
        else sold out
          B->>A: warn
        end
      end`);
    const [loop, alt] = Object.values(d.model.interactionFragments!);
    expect([loop.fragmentKind, loop.operands[0].guard, loop.operands[0].messageIds.length]).toEqual(['LOOP', 'every item', 2]);
    expect(alt.parentFragmentId).toBe(loop.id);
    expect(loop.operands[0].fragmentIds).toEqual([alt.id]);
    expect(alt.operands.map((o) => [o.guard, o.messageIds.length])).toEqual([['in stock', 1], ['sold out', 1]]);
    expect(alt.coveredLifelineIds).toHaveLength(3);
  });

  it('lets every branch answer the same call', () => {
    const d = read('sequenceDiagram\nA->>+B: ask\nalt yes\nB-->>A: fine\nelse no\nB-->>-A: sorry\nend\nA->>B: next');
    expect(messages(d).map((m) => m[1])).toEqual(['SYNC', 'REPLY', 'REPLY', 'SYNC']);
    const byText = (name: string) => Object.values(d.model.messages!).find((m) => m.name === name)!;
    expect([byText('fine').inReplyTo, byText('sorry').inReplyTo]).toEqual([byText('ask').id, byText('ask').id]);
    const bar = Object.values(d.model.activations!).find((a) => a.startMessageId === byText('ask').id)!;
    expect(bar.endMessageId).toBe(byText('sorry').id);
  });

  it('turns a critical region with ways out into a choice', () => {
    const d = read('sequenceDiagram\ncritical connect\nA->>B: open\noption timeout\nA->>A: log\nend');
    const [f] = Object.values(d.model.interactionFragments!);
    expect([f.fragmentKind, f.operands.map((o) => o.guard)]).toEqual(['ALT', ['connect', 'timeout']]);
  });

  it('creates and destroys participants with the message that does it', () => {
    const d = read('sequenceDiagram\nA->>B: hi\ncreate participant C\nB->>C: make\ndestroy C\nB-xC: stop');
    expect(messages(d).map((m) => m[1])).toEqual(['SYNC', 'CREATE', 'DESTROY']);
    expect(d.skipped.map((s) => s.reason)).toEqual(['arrowHead']);
  });

  it('keeps notes, level with their moment, beside the lifelines', () => {
    const d = read('sequenceDiagram\nA->>B: one\nNote over A,B: first<br/>second\nB->>A: two\nNote right of B: last');
    const notes = d.view.nodes.filter((n) => !n.elementId);
    expect(notes.map((n) => [n.noteTitle, n.content])).toEqual([['A, B', 'first\nsecond'], ['B', 'last']]);
    expect(notes[1].y).toBeGreaterThan(notes[0].y);
    expect(notes[0].x).toBeGreaterThan(Math.max(...d.view.nodes.filter((n) => n.elementId).map((n) => n.x)));
  });

  it('says what it leaves out, with its line', () => {
    const d = read('sequenceDiagram\nbox Aqua Team\nparticipant A\nend\nrect rgb(1,2,3)\nA->>B: hi\nend\nwhat is this\nloop nothing\nend');
    expect(d.skipped.map((s) => [s.line, s.reason])).toEqual([[2, 'box'], [5, 'background'], [8, 'unreadable'], [9, 'emptyBlock']]);
    expect(messages(d)).toHaveLength(1);
    expect(Object.keys(d.model.interactionFragments!)).toHaveLength(0);
  });
});

describe('finding diagrams in a text', () => {
  it('takes every mermaid block of a Markdown document', () => {
    const found = readMermaid('# Doc\n```mermaid\nsequenceDiagram\nA->>B: x\n```\ntext\n```js\nlet a;\n```\n```mermaid\n---\ntitle: Shop\n---\nclassDiagram\nclass A\n```\n```mermaid\nflowchart TD\na-->b\n```');
    expect(found.map((f) => [f.kind, f.keyword, f.title])).toEqual([
      ['sequence', 'sequenceDiagram', undefined], ['class', 'classDiagram', 'Shop'], ['unsupported', 'flowchart', undefined],
    ]);
    expect(found[0].statements[0]).toEqual({ text: 'A->>B: x', line: 4 });
  });

  it('decodes entities without cutting the statement at their semicolon', () => {
    const d = read('sequenceDiagram; A->>B: one#59; two &amp; three; B->>A: four %% five');
    expect(messages(d).map((m) => m[3])[0]).toBe('one; two & three');
    expect(messages(d)).toHaveLength(2);
  });

  it('never throws on broken text', async () => {
    const pieces = ['A->>B: x', 'end', 'else', 'alt', 'loop a', 'destroy A', 'create participant', '-->>', 'A->>', ':', 'class {', '}', '{', '<|--', 'A <|--', 'note', '"', '~', 'activate Z', '- : -', 'rect', '```'];
    for (let i = 0; i < 300; i += 1) {
      const body = Array.from({ length: 6 }, (_, j) => pieces[(i * 7 + j * j * (i + 3)) % pieces.length]).join('\n');
      for (const source of readMermaid(`sequenceDiagram\n${body}`)) readSequence(source);
      for (const source of readMermaid(`classDiagram\n${body}`)) await readClasses(source);
    }
  });

  it('finds nothing in an empty text', () => expect(readMermaid(' \n\n')).toEqual([]));
});
