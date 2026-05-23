// infrastructure/lib/stacks/network-stack.ts
// Architect Agent — Week 1 Deliverable
// Tickets: RAIL-002

import * as cdk from 'aws-cdk-lib';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as ssm from 'aws-cdk-lib/aws-ssm';
import { Construct } from 'constructs';

interface NetworkStackProps extends cdk.StackProps {
  environment: 'dev' | 'staging' | 'prod';
}

export class NetworkStack extends cdk.Stack {
  public readonly vpc: ec2.Vpc;
  public readonly lambdaSG: ec2.SecurityGroup;
  public readonly rdsSG: ec2.SecurityGroup;
  public readonly redisSG: ec2.SecurityGroup;

  constructor(scope: Construct, id: string, props: NetworkStackProps) {
    super(scope, id, props);

    const { environment } = props;
    const isProd = environment === 'prod';

    // ─── VPC ────────────────────────────────────────────────────────────────
    // 3-tier: Public (ALB/NAT) | Private (Lambda/App) | Isolated (RDS/Redis)
    this.vpc = new ec2.Vpc(this, 'VPC', {
      vpcName: `railbook-${environment}`,
      maxAzs: isProd ? 3 : 2,           // prod spans 3 AZs; dev/staging use 2
      natGateways: isProd ? 2 : 1,       // prod uses 2 NATs for HA; dev uses 1 to save cost
      subnetConfiguration: [
        {
          name: 'Public',
          subnetType: ec2.SubnetType.PUBLIC,
          cidrMask: 24,
        },
        {
          name: 'Private',                // Lambda, App servers
          subnetType: ec2.SubnetType.PRIVATE_WITH_EGRESS,
          cidrMask: 24,
        },
        {
          name: 'Isolated',               // RDS, ElastiCache — no internet access
          subnetType: ec2.SubnetType.PRIVATE_ISOLATED,
          cidrMask: 28,
        },
      ],
    });

    // ─── Security Groups ────────────────────────────────────────────────────

    // Lambda SG — outbound to RDS, Redis, and HTTPS (All Aboard API)
    this.lambdaSG = new ec2.SecurityGroup(this, 'LambdaSG', {
      vpc: this.vpc,
      securityGroupName: `railbook-${environment}-lambda`,
      description: 'Lambda functions — outbound to RDS and Redis only',
      allowAllOutbound: false,
    });
    this.lambdaSG.addEgressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(443), 'HTTPS to All Aboard API');

    // RDS SG — inbound from Lambda only on port 5432
    this.rdsSG = new ec2.SecurityGroup(this, 'RDSSG', {
      vpc: this.vpc,
      securityGroupName: `railbook-${environment}-rds`,
      description: 'RDS PostgreSQL — inbound from Lambda SG only',
      allowAllOutbound: false,
    });
    this.rdsSG.addIngressRule(this.lambdaSG, ec2.Port.tcp(5432), 'Lambda → PostgreSQL');

    // Redis SG — inbound from Lambda only on port 6379
    this.redisSG = new ec2.SecurityGroup(this, 'RedisSG', {
      vpc: this.vpc,
      securityGroupName: `railbook-${environment}-redis`,
      description: 'ElastiCache Redis — inbound from Lambda SG only',
      allowAllOutbound: false,
    });
    this.redisSG.addIngressRule(this.lambdaSG, ec2.Port.tcp(6379), 'Lambda → Redis');

    // Allow Lambda outbound to RDS and Redis (complete the pair)
    this.lambdaSG.addEgressRule(this.rdsSG, ec2.Port.tcp(5432), 'Lambda → RDS');
    this.lambdaSG.addEgressRule(this.redisSG, ec2.Port.tcp(6379), 'Lambda → Redis');

    // ─── VPC Flow Logs ──────────────────────────────────────────────────────
    // Capture all traffic metadata for security analysis in CloudWatch
    if (isProd || environment === 'staging') {
      this.vpc.addFlowLog('FlowLogs', {
        trafficType: ec2.FlowLogTrafficType.ALL,
        destination: ec2.FlowLogDestination.toCloudWatchLogs(),
      });
    }

    // ─── SSM Parameter Store Outputs ────────────────────────────────────────
    // All downstream stacks read from SSM — no cross-stack references needed
    new ssm.StringParameter(this, 'VpcIdParam', {
      parameterName: `/railbook/${environment}/network/vpcId`,
      stringValue: this.vpc.vpcId,
      description: `RailBook ${environment} VPC ID`,
    });

    new ssm.StringParameter(this, 'LambdaSGParam', {
      parameterName: `/railbook/${environment}/network/lambdaSGId`,
      stringValue: this.lambdaSG.securityGroupId,
      description: `RailBook ${environment} Lambda Security Group ID`,
    });

    new ssm.StringParameter(this, 'RdsSGParam', {
      parameterName: `/railbook/${environment}/network/rdsSGId`,
      stringValue: this.rdsSG.securityGroupId,
    });

    new ssm.StringParameter(this, 'RedisSGParam', {
      parameterName: `/railbook/${environment}/network/redisSGId`,
      stringValue: this.redisSG.securityGroupId,
    });

    // Private subnet IDs (for Lambda, RDS, Redis placement)
    new ssm.StringListParameter(this, 'PrivateSubnetIds', {
      parameterName: `/railbook/${environment}/network/privateSubnetIds`,
      stringListValue: this.vpc.privateSubnets.map(s => s.subnetId),
    });

    new ssm.StringListParameter(this, 'IsolatedSubnetIds', {
      parameterName: `/railbook/${environment}/network/isolatedSubnetIds`,
      stringListValue: this.vpc.isolatedSubnets.map(s => s.subnetId),
    });

    // ─── Stack Outputs ───────────────────────────────────────────────────────
    new cdk.CfnOutput(this, 'VpcId', { value: this.vpc.vpcId, exportName: `RailBook-${environment}-VpcId` });
    new cdk.CfnOutput(this, 'LambdaSGId', { value: this.lambdaSG.securityGroupId });
  }
}
