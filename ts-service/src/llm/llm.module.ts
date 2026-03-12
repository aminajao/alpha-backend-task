import { Module } from '@nestjs/common';

import { FakeSummarizationProvider } from './fake-summarization.provider';
import { GeminiSummarizationProvider } from './gemini-summarization.provider';
import { SUMMARIZATION_PROVIDER } from './summarization-provider.interface';

const summarizationProvider = process.env.GEMINI_API_KEY
  ? { provide: SUMMARIZATION_PROVIDER, useClass: GeminiSummarizationProvider }
  : { provide: SUMMARIZATION_PROVIDER, useClass: FakeSummarizationProvider };

@Module({
  providers: [summarizationProvider],
  exports: [SUMMARIZATION_PROVIDER],
})
export class LlmModule {}
