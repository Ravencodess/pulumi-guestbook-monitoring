import * as k8s from "@pulumi/kubernetes";
import * as pulumi from "@pulumi/pulumi";

export interface ServiceMonitorsArgs {
    monitoringNamespace: pulumi.Input<string>;
    guestbookNamespace: pulumi.Input<string>;
    releaseLabel: pulumi.Input<string>;
    dependsOn: pulumi.Resource[];
}

export class ServiceMonitors extends pulumi.ComponentResource {
    constructor(name: string, args: ServiceMonitorsArgs, opts?: pulumi.ComponentResourceOptions) {
        super("app:monitoring:ServiceMonitors", name, {}, opts);

        const commonLabels = { release: args.releaseLabel };

        new k8s.apiextensions.CustomResource(
            `${name}-frontend-sm`,
            {
                apiVersion: "monitoring.coreos.com/v1",
                kind: "ServiceMonitor",
                metadata: {
                    name: "guestbook-frontend",
                    namespace: args.monitoringNamespace,
                    labels: commonLabels,
                },
                spec: {
                    namespaceSelector: { matchNames: [args.guestbookNamespace] },
                    selector: { matchLabels: { "app.kubernetes.io/component": "frontend" } },
                    endpoints: [
                        {
                            port: "metrics",
                            interval: "15s",
                            path: "/metrics",
                        },
                    ],
                },
            },
            { parent: this, dependsOn: args.dependsOn },
        );

        new k8s.apiextensions.CustomResource(
            `${name}-redis-master-sm`,
            {
                apiVersion: "monitoring.coreos.com/v1",
                kind: "ServiceMonitor",
                metadata: {
                    name: "guestbook-redis-master",
                    namespace: args.monitoringNamespace,
                    labels: commonLabels,
                },
                spec: {
                    namespaceSelector: { matchNames: [args.guestbookNamespace] },
                    selector: { matchLabels: { "app.kubernetes.io/component": "redis-master" } },
                    endpoints: [{ port: "metrics", interval: "15s", path: "/metrics" }],
                },
            },
            { parent: this, dependsOn: args.dependsOn },
        );

        new k8s.apiextensions.CustomResource(
            `${name}-redis-replica-sm`,
            {
                apiVersion: "monitoring.coreos.com/v1",
                kind: "ServiceMonitor",
                metadata: {
                    name: "guestbook-redis-replica",
                    namespace: args.monitoringNamespace,
                    labels: commonLabels,
                },
                spec: {
                    namespaceSelector: { matchNames: [args.guestbookNamespace] },
                    selector: { matchLabels: { "app.kubernetes.io/component": "redis-replica" } },
                    endpoints: [{ port: "metrics", interval: "15s", path: "/metrics" }],
                },
            },
            { parent: this, dependsOn: args.dependsOn },
        );
    }
}
