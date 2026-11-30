/** Genie route: ask the PdM Genie space a question in plain English. */
import type { Application } from 'express';
import { type PdmAppKit, fail } from './shared';

export function registerGenieRoutes(app: Application, appkit: PdmAppKit) {
  // Ask the Genie space a question and return the answer text, generated SQL, and up to 12 rows.
  app.post('/api/pdm/genie-ask', async (req, res) => {
    try {
      const { question } = req.body as { question?: string };
      if (!question || typeof question !== 'string') {
        res.status(400).json({ error: 'question is required' });
        return;
      }

      let text = '';
      let sql: string | undefined;
      let columns: string[] | undefined;
      let rows: unknown[][] | undefined;

      for await (const event of appkit.genie.sendMessage('default', question)) {
        if (event.type === 'message_result') {
          // message.content echoes the question; the answer is in the attachments,
          // either a text reply or a query (description + generated SQL)
          for (const att of event.message?.attachments ?? []) {
            if (att.text?.content) {
              text = att.text.content;
            } else if (att.query?.description) {
              text = att.query.description;
              sql = att.query.query;
            }
          }
        } else if (event.type === 'query_result') {
          // Result rows arrive in a separate event
          const cols = event.data?.manifest?.schema?.columns;
          if (cols) columns = cols.map((c) => c.name ?? '');
          if (event.data?.result?.data_array) rows = event.data.result.data_array.slice(0, 12);
        }
      }

      res.json({ text: text || 'Genie returned a result.', sql, columns, rows });
    } catch (err) {
      fail(res, 'ask Genie', err);
    }
  });
}
