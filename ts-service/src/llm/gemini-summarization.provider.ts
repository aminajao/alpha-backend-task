import { GoogleGenerativeAI } from '@google/generative-ai';
import { Injectable, Logger } from '@nestjs/common';

import {
  CandidateSummaryInput,
  CandidateSummaryResult,
  RecommendedDecision,
  SummarizationProvider,
} from './summarization-provider.interface';

const MODEL_NAME = 'gemini-1.5-flash';
const PROMPT_TEMPLATE = `You are an expert technical recruiter. Review the following candidate documents and produce a structured evaluation.

Respond ONLY with valid JSON matching this exact schema:
{
  "score": <integer 0-100>,
  "strengths": [<string>, ...],
  "concerns": [<string>, ...],
  "summary": "<one paragraph summary>",
  "recommendedDecision": "<advance|hold|reject>"
}

Candidate ID: {{candidateId}}

Documents:
{{documents}}
`;

@Injectable()
export class GeminiSummarizationProvider implements SummarizationProvider {
  private readonly logger = new Logger(GeminiSummarizationProvider.name);
  private readonly genAI: GoogleGenerativeAI;

  constructor() {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error('GEMINI_API_KEY environment variable is not set');
    }
    this.genAI = new GoogleGenerativeAI(apiKey);
  }

  async generateCandidateSummary(input: CandidateSummaryInput): Promise<CandidateSummaryResult> {
    const model = this.genAI.getGenerativeModel({
      model: MODEL_NAME,
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.2,
      },
    });

    const prompt = PROMPT_TEMPLATE.replace('{{candidateId}}', input.candidateId).replace(
      '{{documents}}',
      input.documents.join('\n\n'),
    );

    this.logger.debug(`Sending summarization request for candidate ${input.candidateId}`);

    const response = await model.generateContent(prompt);
    const text = response.response.text();

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error(`LLM returned non-JSON response: ${text.slice(0, 200)}`);
    }

    return this.mapToResult(parsed);
  }

  private mapToResult(raw: unknown): CandidateSummaryResult {
    if (typeof raw !== 'object' || raw === null) {
      throw new Error('LLM response is not an object');
    }

    const r = raw as Record<string, unknown>;
    const validDecisions: RecommendedDecision[] = ['advance', 'hold', 'reject'];

    const score = typeof r.score === 'number' ? r.score : Number(r.score);
    if (isNaN(score) || score < 0 || score > 100) {
      throw new Error(`Invalid score from LLM: ${String(r.score)}`);
    }

    if (!Array.isArray(r.strengths)) {
      throw new Error('Missing strengths array in LLM response');
    }
    if (!Array.isArray(r.concerns)) {
      throw new Error('Missing concerns array in LLM response');
    }
    if (typeof r.summary !== 'string' || !r.summary.trim()) {
      throw new Error('Missing summary in LLM response');
    }
    if (!validDecisions.includes(r.recommendedDecision as RecommendedDecision)) {
      throw new Error(`Invalid recommendedDecision: ${String(r.recommendedDecision)}`);
    }

    return {
      score,
      strengths: r.strengths as string[],
      concerns: r.concerns as string[],
      summary: r.summary,
      recommendedDecision: r.recommendedDecision as RecommendedDecision,
    };
  }
}
