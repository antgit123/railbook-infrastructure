#!/usr/bin/env node
// infrastructure/bin/railbook.ts
// AWS CDK App Entry Point — RailBook Platform
// Architect Agent — Week 1 Deliverable

import 'source-map-support/register';
import * as cdk from 'aws-cdk-lib';
import { NetworkStack } from '../lib/stacks/network-stack';
import { AuthStack } from '../lib/stacks/auth-stack';
import { PipelineStack } from '../lib/stacks/pipeline-stack';

const app = new cdk.App();

// ─── Environment Config ───────────────────────────────────────────────────────
const envConfig = {
  dev: {
    account: process.env.CDK_DEV_ACCOUNT ?? process.env.CDK_DEFAULT_ACCOUNT,
    region: process.env.CDK_DEFAULT_REGION ?? 'ap-southeast-2',
  },
  staging: {
    account: process.env.CDK_STAGING_ACCOUNT ?? process.env.CDK_DEFAULT_ACCOUNT,
    region: process.env.CDK_DEFAULT_REGION ?? 'ap-southeast-2',
  },
  prod: {
    account: process.env.CDK_PROD_ACCOUNT ?? process.env.CDK_DEFAULT_ACCOUNT,
    region: process.env.CDK_DEFAULT_REGION ?? 'ap-southeast-2',
  },
};

const commonTags = {
  Project: 'RailBook',
  ManagedBy: 'CDK',
  Repository: 'github.com/your-org/railbook',
};

// ─── Dev Environment ─────────────────────────────────────────────────────────
const devNetwork = new NetworkStack(app, 'RailBook-Dev-Network', {
  env: envConfig.dev,
  environment: 'dev',
  tags: { ...commonTags, Environment: 'dev' },
});

const devAuth = new AuthStack(app, 'RailBook-Dev-Auth', {
  env: envConfig.dev,
  environment: 'dev',
  tags: { ...commonTags, Environment: 'dev' },
});
devAuth.addDependency(devNetwork);

// ─── Staging Environment ─────────────────────────────────────────────────────
const stagingNetwork = new NetworkStack(app, 'RailBook-Staging-Network', {
  env: envConfig.staging,
  environment: 'staging',
  tags: { ...commonTags, Environment: 'staging' },
});

const stagingAuth = new AuthStack(app, 'RailBook-Staging-Auth', {
  env: envConfig.staging,
  environment: 'staging',
  tags: { ...commonTags, Environment: 'staging' },
});
stagingAuth.addDependency(stagingNetwork);

// ─── Prod Environment ────────────────────────────────────────────────────────
const prodNetwork = new NetworkStack(app, 'RailBook-Prod-Network', {
  env: envConfig.prod,
  environment: 'prod',
  tags: { ...commonTags, Environment: 'prod' },
});

const prodAuth = new AuthStack(app, 'RailBook-Prod-Auth', {
  env: envConfig.prod,
  environment: 'prod',
  tags: { ...commonTags, Environment: 'prod' },
});
prodAuth.addDependency(prodNetwork);

// ─── Pipeline (deploys all environments) ─────────────────────────────────────
new PipelineStack(app, 'RailBook-Pipeline', {
  env: envConfig.prod, // pipeline lives in prod account
  tags: { ...commonTags },
});

app.synth();
