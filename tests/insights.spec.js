// @ts-check
const { test, expect } = require('@playwright/test');

test('Insights shows signed-in cloud feedback on a device with no local history', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('vault-recall:hintDismissed', 'true');
    localStorage.setItem('vault-recall:onboarded', 'true');
    localStorage.setItem('vault-recall:viewMode', JSON.stringify('analytics'));
    localStorage.setItem('vault-recall:notes', JSON.stringify({}));
    localStorage.setItem('vault-recall:aiFeedbackHistory', JSON.stringify([]));
  });
  await page.goto('/#/insights');
  await page.evaluate(() => {
    window.cloudSync = {
      isAuthenticated: () => true,
      getTestResults: () => [{
        test_title: 'Cloud Deck',
        ai_feedback_lang: 'en',
        taken_at: '2026-12-15T00:00:00Z',
        ai_feedback: {
          tip: 'Cloud feedback tip.',
          explanations: [{ q: 'Term', note: 'Cloud explanation.' }],
          judge: { score: 88, verdict: 'supported', rationale: 'Grounded.' }
        }
      }]
    };
    window.dispatchEvent(new Event('cloud-hydrated'));
  });
  await expect(page.locator('#analytics-workspace')).toContainText('Cloud feedback tip.');
  await expect(page.locator('#analytics-workspace')).toContainText('88/100');
});

test('Insights renders after refresh and shows the Groq judge', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('vault-recall:hintDismissed', 'true');
    localStorage.setItem('vault-recall:onboarded', 'true');
    localStorage.setItem('vault-recall:viewMode', JSON.stringify('analytics'));
    localStorage.setItem('vault-recall:notes', JSON.stringify({}));
    localStorage.setItem('vault-recall:aiFeedbackHistory', JSON.stringify([{
      title: 'Deep Learning #2 (5)',
      lang: 'en',
      tip: 'Match definitions carefully.',
      explanations: [{ q: 'Dropout', note: 'Dropout randomly zeroes units.' }],
      judge: {
        provider: 'Groq',
        model: 'openai/gpt-oss-20b',
        score: 90,
        verdict: 'supported',
        rationale: 'The feedback is grounded in the missed cards.',
        flags: []
      }
    }]));
  });

  await page.goto('/#/insights');
  await page.evaluate(() => {
    window.cloudSync = { isAuthenticated: () => true, getTestResults: () => [] };
    window.dispatchEvent(new Event('cloud-hydrated'));
  });

  await expect(page.locator('#analytics-workspace')).toContainText('Insights');
  await expect(page.locator('#analytics-workspace')).not.toContainText('Quiz progress');
  await expect(page.locator('#analytics-workspace')).toContainText('Groq judge: 90/100 (supported)');
  await expect(page.locator('#analytics-workspace')).not.toContainText('complete term/definition row');
});

test('Insights does not show quiz progress or test totals from leftover results', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('vault-recall:hintDismissed', 'true');
    localStorage.setItem('vault-recall:onboarded', 'true');
    localStorage.setItem('vault-recall:viewMode', JSON.stringify('analytics'));
    localStorage.setItem('vault-recall:notes', JSON.stringify({
      '__TEST_RESULTS__':
        'Test: Deck A\nDate: 2026-12-01\nScore: 8/10 (80%)\n---\n' +
        'Test: Deck B\nDate: 2026-12-02\nScore: 6/10 (60%)\n',
    }));
  });
  await page.goto('/#/insights');
  await page.evaluate(() => {
    window.cloudSync = {
      isAuthenticated: () => true,
      getTestResults: () => [{
        test_title: 'Deck A', score_pct: '80',
        taken_at: '2026-12-01T00:00:00Z', ai_feedback: null
      }]
    };
    window.dispatchEvent(new Event('cloud-hydrated'));
  });
  const ws = page.locator('#analytics-workspace');
  await expect(ws).toContainText('Insights');
  await expect(ws).not.toContainText('Quiz progress');
  await expect(ws).not.toContainText('Total Tests Taken');
  await expect(page.locator('.analytics-graph-card')).toHaveCount(0);
  await expect(page.locator('.analytics-card-combined')).toHaveCount(0);
});

test('Insights shows Gemini and Groq token usage', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('vault-recall:hintDismissed', 'true');
    localStorage.setItem('vault-recall:onboarded', 'true');
    localStorage.setItem('vault-recall:viewMode', JSON.stringify('analytics'));
    localStorage.setItem('vault-recall:notes', JSON.stringify({}));
    localStorage.setItem('vault-recall:aiFeedbackHistory', JSON.stringify([{
      title: 'Usage Deck', lang: 'en', tip: 'Tip.', explanations: [],
      usage: {
        gemini: { totalTokens: 321, latencyMs: 900 },
        groq: { totalTokens: 210, latencyMs: 450 }
      }
    }]));
  });
  await page.goto('/#/insights');
  await page.evaluate(() => {
    window.cloudSync = { isAuthenticated: () => true, getTestResults: () => [] };
    window.dispatchEvent(new Event('cloud-hydrated'));
  });
  await expect(page.locator('#analytics-workspace')).toContainText('Gemini usage');
  await expect(page.locator('#analytics-workspace')).toContainText('Groq usage');
  await expect(page.locator('#analytics-workspace')).toContainText('321 tokens');
  await expect(page.locator('#analytics-workspace')).toContainText('210 tokens');
});


test('signed-out Insights hides leftover local AI feedback', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('vault-recall:hintDismissed', 'true');
    localStorage.setItem('vault-recall:onboarded', 'true');
    localStorage.setItem('vault-recall:viewMode', JSON.stringify('analytics'));
    localStorage.setItem('vault-recall:notes', JSON.stringify({}));
    localStorage.setItem('vault-recall:aiFeedbackHistory', JSON.stringify([{
      title: 'Private Deck', lang: 'en', tip: 'Private feedback.', explanations: []
    }]));
  });
  await page.goto('/#/insights');
  await expect(page.locator('#analytics-workspace')).not.toContainText('Private feedback.');
});

test('Insights merges Groq judge from local copy when cloud feedback is stale', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('vault-recall:hintDismissed', 'true');
    localStorage.setItem('vault-recall:onboarded', 'true');
    localStorage.setItem('vault-recall:viewMode', JSON.stringify('analytics'));
    localStorage.setItem('vault-recall:notes', JSON.stringify({}));
    localStorage.setItem('vault-recall:aiFeedbackHistory', JSON.stringify([{
      title: 'NLP Deck', lang: 'en', date: '2026-12-24',
      tip: 'Review embeddings.',
      explanations: [{ q: 'Word2Vec', note: 'CBOW and Skip-gram.' }],
      judge: { score: '92', verdict: 'supported', rationale: 'Grounded.' }
    }]));
  });
  await page.goto('/#/insights');
  await page.evaluate(() => {
    window.cloudSync = {
      isAuthenticated: () => true,
      getTestResults: () => [{
        test_title: 'NLP Deck', ai_feedback_lang: 'en',
        taken_at: '2026-12-24T20:34:00Z',
        ai_feedback: {
          tip: 'Review embeddings.',
          explanations: [{ q: 'Word2Vec', note: 'CBOW and Skip-gram.' }]
        }
      }]
    };
    window.dispatchEvent(new Event('cloud-hydrated'));
  });
  await expect(page.locator('#analytics-workspace')).toContainText('Groq judge: 92/100 (supported)');
});

test('Insights does not fabricate a Groq score when judge is absent', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('vault-recall:hintDismissed', 'true');
    localStorage.setItem('vault-recall:onboarded', 'true');
    localStorage.setItem('vault-recall:viewMode', JSON.stringify('analytics'));
    localStorage.setItem('vault-recall:notes', JSON.stringify({}));
    localStorage.setItem('vault-recall:aiFeedbackHistory', JSON.stringify([{
      title: 'No Judge Deck', lang: 'en', tip: 'Tip.', explanations: []
    }]));
  });
  await page.goto('/#/insights');
  await page.evaluate(() => {
    window.cloudSync = { isAuthenticated: () => true, getTestResults: () => [] };
    window.dispatchEvent(new Event('cloud-hydrated'));
  });
  await expect(page.locator('#analytics-workspace')).toContainText('Latest AI Quick Review');
  await expect(page.locator('#analytics-workspace')).not.toContainText('Groq judge:');
});
