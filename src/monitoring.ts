import * as k8s from "@pulumi/kubernetes";
import * as pulumi from "@pulumi/pulumi";

export interface MonitoringArgs {
    namespace: pulumi.Input<string>;
    grafanaAdminPassword: pulumi.Input<string>;
    grafanaServiceType: pulumi.Input<string>;
    releaseName?: string;
    chartVersion?: string;
}

export class Monitoring extends pulumi.ComponentResource {
    public readonly namespace: k8s.core.v1.Namespace;
    public readonly release: k8s.helm.v3.Release;
    public readonly grafanaServiceName: pulumi.Output<string>;
    public readonly prometheusServiceName: pulumi.Output<string>;
    public readonly releaseName: string;

    constructor(name: string, args: MonitoringArgs, opts?: pulumi.ComponentResourceOptions) {
        super("app:monitoring:Monitoring", name, {}, opts);

        const releaseName = args.releaseName ?? "prom";
        this.releaseName = releaseName;

        this.namespace = new k8s.core.v1.Namespace(
            `${name}-ns`,
            { metadata: { name: args.namespace } },
            { parent: this },
        );

        this.release = new k8s.helm.v3.Release(
            `${name}-release`,
            {
                name: releaseName,
                chart: "kube-prometheus-stack",
                version: args.chartVersion ?? "62.7.0",
                namespace: this.namespace.metadata.name,
                repositoryOpts: { repo: "https://prometheus-community.github.io/helm-charts" },
                skipAwait: false,
                timeout: 900,
                values: {
                    prometheus: {
                        prometheusSpec: {
                            serviceMonitorSelectorNilUsesHelmValues: false,
                            podMonitorSelectorNilUsesHelmValues: false,
                            ruleSelectorNilUsesHelmValues: false,
                            retention: "6h",
                            resources: {
                                requests: { cpu: "100m", memory: "400Mi" },
                            },
                        },
                    },
                    grafana: {
                        adminPassword: args.grafanaAdminPassword,
                        service: {
                            type: args.grafanaServiceType,
                        },
                        sidecar: {
                            dashboards: {
                                enabled: true,
                                label: "grafana_dashboard",
                                labelValue: "1",
                                searchNamespace: "ALL",
                            },
                            datasources: {
                                enabled: true,
                            },
                        },
                        defaultDashboardsEnabled: true,
                    },
                    alertmanager: {
                        enabled: false,
                    },
                    kubeControllerManager: { enabled: false },
                    kubeScheduler: { enabled: false },
                    kubeEtcd: { enabled: false },
                    kubeProxy: { enabled: false },
                },
            },
            { parent: this },
        );

        this.grafanaServiceName = pulumi.output(`${releaseName}-grafana`);
        this.prometheusServiceName = pulumi.output(`${releaseName}-kube-prometheus-stack-prometheus`);

        this.registerOutputs({
            namespace: this.namespace.metadata.name,
            releaseName,
        });
    }
}
