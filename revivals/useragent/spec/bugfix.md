# Bugfix Requirements Document

## Introduction

useragent@2.3.0 is dead for this reason: advisory. This spec asks for the smallest change that removes the defect below and keeps every recorded call the same. The souls are .lich/souls/useragent.soul.json, with 8 recorded calls.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN the package receives the attack input for GHSA-mgfv-m47x-4wqp, also CVE-2020-26311: Mozilla/5.0 (XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX... (409 characters, in full in .lich/cases/useragent/attacks.json); Mozilla/5.0 (XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX... (519 characters, in full in .lich/cases/useragent/attacks.json) THEN the system takes time that grows faster than linear in the input length

### Expected Behavior (Correct)

2.1 WHEN the package receives the attack input for GHSA-mgfv-m47x-4wqp, also CVE-2020-26311: Mozilla/5.0 (XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX... (409 characters, in full in .lich/cases/useragent/attacks.json); Mozilla/5.0 (XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX... (519 characters, in full in .lich/cases/useragent/attacks.json) THEN the system SHALL return within the check's time limit, and nothing else may change

### Unchanged Behavior (Regression Prevention)

3.1 WHEN the project calls useragent.parse("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko)"... (111 chars)) (6 recorded calls like this) THEN the system SHALL CONTINUE TO return Agent instance

3.2 WHEN the project calls .toString() on the object returned by useragent.parse("Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHT"... (135 chars)) (2 recorded calls like this) THEN the system SHALL CONTINUE TO return "Mobile Safari 17.2.0 / iOS 17.2.0"
