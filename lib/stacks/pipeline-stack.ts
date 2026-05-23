// infrastructure/lib/stacks/pipeline-stack.ts
// Architect Agent — Week 1 Deliverable
// Tickets: RAIL-004

import * as cdk from 'aws-cdk-lib';
import * as codepipeline from 'aws-cdk-lib/aws-codepipeline';
import * as codepipeline_actions from 'aws-cdk-lib/aws-codepipeline-actions';
import * as codebuild from 'aws-cdk-lib/aws-codebuild';
import * as iam from 'aws-cdk-lib/aws-iam';
import { Construct } from 'constructs';

export class PipelineStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: cdk.StackProps) {
    super(scope, id, props);

    // ─── Source Artifacts ────────────────────────────────────────────────────
    const sourceArtifact = new codepipeline.Artifact('Source');
    const buildArtifact = new codepipeline.Artifact('Build');

    // ─── CodeBuild — Test & Build ────────────────────────────────────────────
    const buildProject = new codebuild.PipelineProject(this, 'BuildProject', {
      projectName: 'railbook-build',
      environment: {
        buildImage: codebuild.LinuxBuildImage.STANDARD_7_0,
        computeType: codebuild.ComputeType.MEDIUM,
      },
      buildSpec: codebuild.BuildSpec.fromObject({
        version: '0.2',
        phases: {
          install: {
            'runtime-versions': { nodejs: '20' },
            commands: ['npm ci --workspaces'],
          },
          build: {
            commands: [
              'npm run type-check',         // TypeScript type check
              'npm run lint',               // ESLint
              'npm run test -- --coverage', // Jest with coverage
              'npm run build',              // Next.js build + CDK synth
            ],
          },
        },
        reports: {
          'jest-coverage': {
            files: ['coverage/clover.xml'],
            'file-format': 'CLOVERXML',
          },
        },
        artifacts: {
          files: ['**/*'],
          'exclude-paths': ['node_modules/**', '.git/**'],
        },
      }),
      cache: codebuild.Cache.local(codebuild.LocalCacheMode.NODE_MODULES),
    });

    // CodeBuild role — read SSM, assume CDK deploy roles
    buildProject.addToRolePolicy(new iam.PolicyStatement({
      actions: ['ssm:GetParameter', 'ssm:GetParameters', 'ssm:GetParametersByPath'],
      resources: [`arn:aws:ssm:${this.region}:${this.account}:parameter/railbook/*`],
    }));

    // ─── CodeBuild — CDK Deploy (per environment) ────────────────────────────
    const makeDeployProject = (env: string) => new codebuild.PipelineProject(
      this,
      `Deploy${env.charAt(0).toUpperCase() + env.slice(1)}`,
      {
        projectName: `railbook-deploy-${env}`,
        environment: {
          buildImage: codebuild.LinuxBuildImage.STANDARD_7_0,
          computeType: codebuild.ComputeType.MEDIUM,
          environmentVariables: {
            ENVIRONMENT: { value: env },
          },
        },
        buildSpec: codebuild.BuildSpec.fromObject({
          version: '0.2',
          phases: {
            install: {
              'runtime-versions': { nodejs: '20' },
              commands: ['npm ci', 'npm install -g aws-cdk'],
            },
            build: {
              commands: [
                `cd infrastructure`,
                `cdk deploy RailBook-${env.charAt(0).toUpperCase() + env.slice(1)}-Network --require-approval never`,
                `cdk deploy RailBook-${env.charAt(0).toUpperCase() + env.slice(1)}-Auth --require-approval never`,
              ],
            },
          },
        }),
      }
    );

    const deployDev = makeDeployProject('dev');
    const deployStaging = makeDeployProject('staging');
    const deployProd = makeDeployProject('prod');

    // Grant CDK deploy permissions
    for (const proj of [deployDev, deployStaging, deployProd]) {
      proj.addToRolePolicy(new iam.PolicyStatement({
        actions: ['sts:AssumeRole'],
        resources: ['arn:aws:iam::*:role/cdk-*'],
      }));
    }

    // ─── Pipeline ────────────────────────────────────────────────────────────
    const pipeline = new codepipeline.Pipeline(this, 'Pipeline', {
      pipelineName: 'railbook-main',
      crossAccountKeys: false,
      restartExecutionOnUpdate: true,
    });

    // Stage 1: Source (GitHub connection — set up manually via AWS Console)
    pipeline.addStage({
      stageName: 'Source',
      actions: [
        new codepipeline_actions.CodeStarConnectionsSourceAction({
          actionName: 'GitHub',
          owner: 'your-org',        // TODO: replace with actual org
          repo: 'railbook',
          branch: 'main',
          connectionArn: `arn:aws:codestar-connections:${this.region}:${this.account}:connection/REPLACE_ME`,
          output: sourceArtifact,
          triggerOnPush: true,
        }),
      ],
    });

    // Stage 2: Build & Test
    pipeline.addStage({
      stageName: 'BuildAndTest',
      actions: [
        new codepipeline_actions.CodeBuildAction({
          actionName: 'Build',
          project: buildProject,
          input: sourceArtifact,
          outputs: [buildArtifact],
        }),
      ],
    });

    // Stage 3: Deploy to Dev
    pipeline.addStage({
      stageName: 'DeployDev',
      actions: [
        new codepipeline_actions.CodeBuildAction({
          actionName: 'DeployDev',
          project: deployDev,
          input: buildArtifact,
        }),
      ],
    });

    // Stage 4: Deploy to Staging
    pipeline.addStage({
      stageName: 'DeployStaging',
      actions: [
        new codepipeline_actions.CodeBuildAction({
          actionName: 'DeployStaging',
          project: deployStaging,
          input: buildArtifact,
        }),
      ],
    });

    // Stage 5: Manual Approval + Deploy to Prod
    pipeline.addStage({
      stageName: 'DeployProd',
      actions: [
        new codepipeline_actions.ManualApprovalAction({
          actionName: 'ApproveRelease',
          additionalInformation: 'Confirm all staging tests passed and sign-off is complete.',
          runOrder: 1,
        }),
        new codepipeline_actions.CodeBuildAction({
          actionName: 'DeployProd',
          project: deployProd,
          input: buildArtifact,
          runOrder: 2,
        }),
      ],
    });

    // ─── cdk.json context ────────────────────────────────────────────────────
    // NOTE: Create infrastructure/cdk.json with this content:
    // {
    //   "app": "npx ts-node --prefer-ts-exts bin/railbook.ts",
    //   "context": {
    //     "@aws-cdk/aws-lambda:recognizeLayerVersion": true,
    //     "@aws-cdk/core:checkSecretUsage": true,
    //     "@aws-cdk/aws-iam:minimizePolicies": true,
    //     "railbook:environments": {
    //       "dev":     { "account": "ACCOUNT_ID_DEV",     "region": "ap-southeast-2" },
    //       "staging": { "account": "ACCOUNT_ID_STAGING", "region": "ap-southeast-2" },
    //       "prod":    { "account": "ACCOUNT_ID_PROD",    "region": "ap-southeast-2" }
    //     }
    //   }
    // }
  }
}
