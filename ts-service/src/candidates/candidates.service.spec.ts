import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';

import { CandidateDocument } from '../entities/candidate-document.entity';
import { CandidateSummary } from '../entities/candidate-summary.entity';
import { SampleCandidate } from '../entities/sample-candidate.entity';
import { QueueService } from '../queue/queue.service';
import { CandidatesService } from './candidates.service';
import { CreateDocumentDto } from './dto/create-document.dto';

describe('CandidatesService', () => {
  let service: CandidatesService;

  const candidateRepository = {
    findOne: jest.fn(),
  };

  const documentRepository = {
    create: jest.fn(),
    save: jest.fn(),
    find: jest.fn(),
  };

  const summaryRepository = {
    create: jest.fn(),
    save: jest.fn(),
    find: jest.fn(),
    findOne: jest.fn(),
  };

  const queueService = {
    enqueue: jest.fn(),
    getQueuedJobs: jest.fn().mockReturnValue([]),
  };

  const CANDIDATE_ID = 'candidate-1';
  const WORKSPACE_ID = 'workspace-1';
  const SUMMARY_ID = 'summary-1';

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CandidatesService,
        { provide: getRepositoryToken(SampleCandidate), useValue: candidateRepository },
        { provide: getRepositoryToken(CandidateDocument), useValue: documentRepository },
        { provide: getRepositoryToken(CandidateSummary), useValue: summaryRepository },
        { provide: QueueService, useValue: queueService },
      ],
    }).compile();

    service = module.get<CandidatesService>(CandidatesService);
  });

  describe('uploadDocument', () => {
    const dto: CreateDocumentDto = {
      documentType: 'resume',
      fileName: 'cv.pdf',
      storageKey: 'uploads/candidate-1/cv.pdf',
      rawText: 'Software engineer with 5 years experience.',
    };

    it('saves document and returns it', async () => {
      candidateRepository.findOne.mockResolvedValue({ id: CANDIDATE_ID, workspaceId: WORKSPACE_ID });
      const built = { id: 'doc-1', candidateId: CANDIDATE_ID, ...dto };
      documentRepository.create.mockReturnValue(built);
      documentRepository.save.mockResolvedValue(built);

      const result = await service.uploadDocument(CANDIDATE_ID, WORKSPACE_ID, dto);

      expect(candidateRepository.findOne).toHaveBeenCalledWith({
        where: { id: CANDIDATE_ID, workspaceId: WORKSPACE_ID },
      });
      expect(documentRepository.create).toHaveBeenCalled();
      expect(documentRepository.save).toHaveBeenCalled();
      expect(result.documentType).toBe('resume');
    });

    it('throws NotFoundException when candidate does not belong to workspace', async () => {
      candidateRepository.findOne.mockResolvedValue(null);

      await expect(service.uploadDocument(CANDIDATE_ID, 'wrong-workspace', dto)).rejects.toThrow(
        NotFoundException,
      );
      expect(documentRepository.save).not.toHaveBeenCalled();
    });
  });

  describe('requestSummaryGeneration', () => {
    it('creates a pending summary and enqueues a job', async () => {
      candidateRepository.findOne.mockResolvedValue({ id: CANDIDATE_ID, workspaceId: WORKSPACE_ID });
      const pending = { id: SUMMARY_ID, candidateId: CANDIDATE_ID, status: 'pending' };
      summaryRepository.create.mockReturnValue(pending);
      summaryRepository.save.mockResolvedValue(pending);

      const result = await service.requestSummaryGeneration(CANDIDATE_ID, WORKSPACE_ID);

      expect(result.status).toBe('pending');
      expect(queueService.enqueue).toHaveBeenCalledWith(
        'generate-summary',
        expect.objectContaining({ summaryId: SUMMARY_ID, candidateId: CANDIDATE_ID }),
      );
    });

    it('throws NotFoundException for unknown candidate', async () => {
      candidateRepository.findOne.mockResolvedValue(null);

      await expect(
        service.requestSummaryGeneration('unknown-candidate', WORKSPACE_ID),
      ).rejects.toThrow(NotFoundException);

      expect(summaryRepository.save).not.toHaveBeenCalled();
    });
  });

  describe('listSummaries', () => {
    it('returns summaries scoped to the candidate and workspace', async () => {
      candidateRepository.findOne.mockResolvedValue({ id: CANDIDATE_ID, workspaceId: WORKSPACE_ID });
      const summaries = [
        { id: 's1', candidateId: CANDIDATE_ID, workspaceId: WORKSPACE_ID, status: 'completed' },
      ];
      summaryRepository.find.mockResolvedValue(summaries);

      const result = await service.listSummaries(CANDIDATE_ID, WORKSPACE_ID);

      expect(summaryRepository.find).toHaveBeenCalledWith({
        where: { candidateId: CANDIDATE_ID, workspaceId: WORKSPACE_ID },
        order: { createdAt: 'DESC' },
      });
      expect(result).toHaveLength(1);
    });
  });

  describe('getSummary', () => {
    it('returns a summary by id within the correct workspace', async () => {
      candidateRepository.findOne.mockResolvedValue({ id: CANDIDATE_ID, workspaceId: WORKSPACE_ID });
      const summary = { id: SUMMARY_ID, candidateId: CANDIDATE_ID, workspaceId: WORKSPACE_ID };
      summaryRepository.findOne.mockResolvedValue(summary);

      const result = await service.getSummary(CANDIDATE_ID, WORKSPACE_ID, SUMMARY_ID);

      expect(summaryRepository.findOne).toHaveBeenCalledWith({
        where: { id: SUMMARY_ID, candidateId: CANDIDATE_ID, workspaceId: WORKSPACE_ID },
      });
      expect(result.id).toBe(SUMMARY_ID);
    });

    it('throws NotFoundException when summary belongs to a different workspace', async () => {
      candidateRepository.findOne.mockResolvedValue({ id: CANDIDATE_ID, workspaceId: WORKSPACE_ID });
      summaryRepository.findOne.mockResolvedValue(null);

      await expect(
        service.getSummary(CANDIDATE_ID, WORKSPACE_ID, 'other-summary'),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
