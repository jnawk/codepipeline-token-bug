import * as cdk from "aws-cdk-lib";
import * as constructs from "constructs";


export class CodeBuildBugPipeline extends cdk.Stack {
    constructor(scope: constructs.Construct, id: string, props?: cdk.StackProps) {
        super(scope, id, props);

        const token = cdk.aws_ssm.StringParameter.fromStringParameterName(
            this,
            "Token",
            "ParamName"
        );

        const basePipeline = new cdk.aws_codepipeline.Pipeline(
            this,
            "BasePipeline",
            {
                pipelineType: cdk.aws_codepipeline.PipelineType.V2,
            }
        );

        const cdkPipelineSourceStage = basePipeline.addStage({
            stageName: "CDKPipelineSource",
        });

        const base64EncodedToken = cdk.Fn.base64(
            cdk.Fn.sub(JSON.stringify({ key: "${value}" }), {
                value: token.stringValue,
            })
        );

        const cdkPipelineSourceArtifact = new cdk.aws_codepipeline.Artifact(
            "CDKPipelineArtifact"
        );

        const cdkPipelineSourceAction =
            new cdk.aws_codepipeline_actions.CodeStarConnectionsSourceAction({
                actionName: "Source",
                owner: "owner",
                repo: "repo",
                branch: "main",
                connectionArn: "",
                output: cdkPipelineSourceArtifact,
                variablesNamespace: "MyNamespace",
            });

        cdkPipelineSourceStage.addAction(cdkPipelineSourceAction);

        const cdkPipeline = new cdk.pipelines.CodePipeline(
            this,
            "CDKPipeline",
            {
                codePipeline: basePipeline,
                // publishAssetsInParallel: false,
                pipelineType: cdk.aws_codepipeline.PipelineType.V2,
                // This is the pipeline itself.
                // crossAccountKeys: true,
                synth: new cdk.pipelines.ShellStep("Synth", {
                    // input: pipelineSource,
                    input: cdk.pipelines.CodePipelineFileSet.fromArtifact(
                        cdkPipelineSourceArtifact
                    ),

                    commands: [
                        // Here's how we build our project.
                        "npm ci",
                        "npx cdk synth",
                    ],
                }),
                // This allows our pipeline itself to be updated automatically.
                // selfMutation: true,
                // our build uses docker to bundle lambda images with dependencies
                // dockerEnabledForSynth: true,
                codeBuildDefaults: {
                    buildEnvironment: {
                        buildImage:
                            cdk.aws_codebuild.LinuxBuildImage.STANDARD_7_0,
                    },
                },
            }
        );


         const cdkPipelineCodeBuildStep = new cdk.pipelines.CodeBuildStep(
            "CDKPipelineCodeBuildStep",
            {
                input: cdk.pipelines.CodePipelineFileSet.fromArtifact(
                        cdkPipelineSourceArtifact
                    ),
                commands: [
                    "npm i -g npm@^9",
                    "env | sort"
                ],
                env: {
                    THIS_ENCODES_CORRECTLY: base64EncodedToken,
                },

                buildEnvironment: {
                    buildImage: cdk.aws_codebuild.LinuxBuildImage.STANDARD_7_0,
                },
            },
        )

        const stage = new cdk.Stage(this, "Stage");
        const stack = new cdk.Stack(stage, "Stack");
        cdkPipeline.addStage(stage, {pre: [cdkPipelineCodeBuildStep]})


        const codePipeline = new cdk.aws_codepipeline.Pipeline(
            this,
            "CodePipeline",
            {
                pipelineType: cdk.aws_codepipeline.PipelineType.V2,
                // crossAccountKeys: true,
                // restartExecutionOnUpdate: true
            }
        );
        const codePipelineSourceStage = codePipeline.addStage({
            stageName: "CodePipelineSource",
        });

        const codePipelineSourceArtifact = new cdk.aws_codepipeline.Artifact(
            "CodePipelineArtifact"
        );

        const codePipelineSourceAction =
            new cdk.aws_codepipeline_actions.CodeStarConnectionsSourceAction({
                actionName: "Source",
                owner: "owner",
                repo: "repo",
                branch: "main",
                connectionArn: "",
                output: codePipelineSourceArtifact,
                variablesNamespace: "MyNamespace",
            });

        codePipelineSourceStage.addAction(codePipelineSourceAction);
        const buildProject = new cdk.aws_codebuild.PipelineProject(
            this,
            "PreviewBuildProject",
            {
                buildSpec: cdk.aws_codebuild.BuildSpec.fromSourceFilename(
                    "inlinebuildspec.yaml"
                ),

                environment: {
                    buildImage: cdk.aws_codebuild.LinuxBuildImage.STANDARD_7_0,
                    privileged: true,
                },
            }
        );

        const managePreviewStackAction =
            new cdk.aws_codepipeline_actions.CodeBuildAction({
                actionName: "ManagePreviewStack",
                project: buildProject,
                input: codePipelineSourceArtifact,
                environmentVariables: {
                    THIS_DOUBLE_ENCODES: {
                        value: base64EncodedToken,
                        type: cdk.aws_codebuild.BuildEnvironmentVariableType
                            .PLAINTEXT,
                    },
                },
            });

        codePipeline.addStage({
            stageName: "ManagePreviewEnvironments",
            actions: [managePreviewStackAction],
        });

        // // ! no more pipeline mutation after this.
        // productionCdkPipeline.buildPipeline()
    }
}
