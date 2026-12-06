import defaultRulesJson from './rules/default-rules.v1.json';
import salaryBenchmarksJson from './rules/salary-benchmarks.v1.json';
import {
  RuleSetConfigSchema,
  SalaryBenchmarkConfigSchema,
  type RuleSetConfig,
  type SalaryBenchmarkConfig,
} from './rules/rule-config.schema';

export function loadDefaultRuleSet(): RuleSetConfig {
  return RuleSetConfigSchema.parse(defaultRulesJson);
}

export function loadSalaryBenchmarks(): SalaryBenchmarkConfig {
  return SalaryBenchmarkConfigSchema.parse(salaryBenchmarksJson);
}
