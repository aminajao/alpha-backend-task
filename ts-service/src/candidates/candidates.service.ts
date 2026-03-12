import { randomUUID } from 'crypto';

import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { CandidateDocument } from '../entities/candidate-document.entity';
import { CandidateSummary } from '../entities/candidate-summary.entity';
import { SampleCandidate } from '../entities/sample-candidate.entity';
import { QueueService } from '../queue/queue.service';
import { CreateDocumentDto } from './dto/create-document.dto';

@Injectable()
export class CandidatesService {
  constructor(
    @InjectRepository(SampleCandidate)
    private readonly candidateRepository: Repository<SampleCandidate>,

    @InjectRepository(CandidateDocument)
    private readonly documentRepository: Repository<CandidateDocument>,

    @InjectRepository(CandidateSummary)
    private readonly summaryRepository: Repository<CandidateSummary>,

    private readonly queueService: QueueService,
  ) {}

  async uploadDocument(
    candidateId: string,
    workspaceId: string,
    dto: CreateDocumentDto,
  ): Promise<CandidateDocument> {
    await this.assertCandidateInWorkspace(candidateId, workspaceId);

    const document = this.documentRepository.create({
      id: randomUUID(),
      candidateId,
      workspaceId,
      documentType: dto.documentType,
      fileName: dto.fileName,
      storageKey: dto.storageKey,
      rawText: dto.rawText,
    });

    return this.documentRepository.save(document);
  }

  async requestSummaryGeneration(
    candidateId: string,
    workspaceId: string,
  ): Promise<CandidateSummary> {
    await this.assertCandidateInWorkspace(candidateId, workspaceId);

    const summary = this.summaryRepository.create({
      id: randomUUID(),
      candidateId,
      workspaceId,
      status: 'pending',
    });

    const saved = await this.summaryRepository.save(summary);

    this.queueService.enqueue('generate-summary', {
      summaryId: saved.id,
      candidateId,
      workspaceId,
    });

    return saved;
  }

  async listSummaries(candidateId: string, workspaceId: string): Promise<CandidateSummary[]> {
    await this.assertCandidateInWorkspace(candidateId, workspaceId);

    return this.summaryRepository.find({
      where: { candidateId, workspaceId },
      order: { createdAt: 'DESC' },
    });
  }

  async getSummary(
    candidateId: string,
    workspaceId: string,
    summaryId: string,
  ): Promise<CandidateSummary> {
    await this.assertCandidateInWorkspace(candidateId, workspaceId);

    const summary = await this.summaryRepository.findOne({
      where: { id: summaryId, candidateId, workspaceId },
    });

    if (!summary) {
      throw new NotFoundException('Summary not found');
    }

    return summary;
  }

  async getDocumentsForCandidate(candidateId: string): Promise<CandidateDocument[]> {
    return this.documentRepository.find({ where: { candidateId } });
  }

  private async assertCandidateInWorkspace(
    candidateId: string,
    workspaceId: string,
  ): Promise<void> {
    const candidate = await this.candidateRepository.findOne({
      where: { id: candidateId, workspaceId },
    });

    if (!candidate) {
      throw new NotFoundException('Candidate not found');
    }
  }
}
