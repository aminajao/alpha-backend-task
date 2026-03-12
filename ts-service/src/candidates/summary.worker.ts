import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { CandidateDocument } from '../entities/candidate-document.entity';
import { CandidateSummary } from '../entities/candidate-summary.entity';
import {
  SUMMARIZATION_PROVIDER,
  SummarizationProvider,
} from '../llm/summarization-provider.interface';
import { QueueService } from '../queue/queue.service';

interface GenerateSummaryPayload {
  summaryId: string;
  candidateId: string;
  workspaceId: string;
}

const PROMPT_VERSION = '1.0';
const PROVIDER_NAME = 'gemini-or-fake';

@Injectable()
export class SummaryWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SummaryWorker.name);
  private readonly processedJobIds = new Set<string>();
  private intervalRef: NodeJS.Timeout | null = null;

  constructor(
    private readonly queueService: QueueService,

    @InjectRepository(CandidateSummary)
    private readonly summaryRepository: Repository<CandidateSummary>,

    @InjectRepository(CandidateDocument)
    private readonly documentRepository: Repository<CandidateDocument>,

    @Inject(SUMMARIZATION_PROVIDER)
    private readonly summarizationProvider: SummarizationProvider,
  ) {}

  onModuleInit(): void {
    this.intervalRef = setInterval(() => void this.processPendingJobs(), 1000);
  }

  onModuleDestroy(): void {
    if (this.intervalRef) {
      clearInterval(this.intervalRef);
    }
  }

  private async processPendingJobs(): Promise<void> {
    const jobs = this.queueService
      .getQueuedJobs()
      .filter((j) => j.name === 'generate-summary' && !this.processedJobIds.has(j.id));

    for (const job of jobs) {
      // Mark as processed immediately to prevent double-processing across ticks
      this.processedJobIds.add(job.id);
      void this.processJob(job.payload as GenerateSummaryPayload);
    }
  }

  private async processJob(payload: GenerateSummaryPayload): Promise<void> {
    const { summaryId, candidateId } = payload;

    try {
      const documents = await this.documentRepository.find({ where: { candidateId } });

      const formattedDocs = documents.map(
        (doc) => `--- ${doc.documentType} (${doc.fileName}) ---\n${doc.rawText}`,
      );

      const result = await this.summarizationProvider.generateCandidateSummary({
        candidateId,
        documents: formattedDocs,
      });

      this.validateResult(result);

      await this.summaryRepository.update(summaryId, {
        status: 'completed',
        score: result.score,
        strengths: result.strengths,
        concerns: result.concerns,
        summary: result.summary,
        recommendedDecision: result.recommendedDecision,
        provider: PROVIDER_NAME,
        promptVersion: PROMPT_VERSION,
        errorMessage: null,
        updatedAt: new Date(),
      });

      this.logger.log(`Summary ${summaryId} completed for candidate ${candidateId}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`Summary ${summaryId} failed: ${message}`);

      await this.summaryRepository.update(summaryId, {
        status: 'failed',
        errorMessage: message,
        updatedAt: new Date(),
      });
    }
  }

  private validateResult(result: unknown): void {
    if (typeof result !== 'object' || result === null) {
      throw new Error('LLM response is not an object');
    }
    const r = result as Record<string, unknown>;

    if (typeof r.score !== 'number' || r.score < 0 || r.score > 100) {
      throw new Error(`Invalid score: ${String(r.score)}`);
    }
    if (!Array.isArray(r.strengths) || r.strengths.length === 0) {
      throw new Error('Missing or empty strengths');
    }
    if (!Array.isArray(r.concerns)) {
      throw new Error('Missing concerns');
    }
    if (typeof r.summary !== 'string' || !r.summary) {
      throw new Error('Missing summary');
    }
    const validDecisions = ['advance', 'hold', 'reject'];
    if (!validDecisions.includes(r.recommendedDecision as string)) {
      throw new Error(`Invalid recommendedDecision: ${String(r.recommendedDecision)}`);
    }
  }
}
