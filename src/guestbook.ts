import * as k8s from "@pulumi/kubernetes";
import * as pulumi from "@pulumi/pulumi";

export interface GuestbookArgs {
    namespace: pulumi.Input<string>;
    frontendServiceType: pulumi.Input<string>;
}

export class Guestbook extends pulumi.ComponentResource {
    public readonly frontendService: k8s.core.v1.Service;
    public readonly redisMasterService: k8s.core.v1.Service;
    public readonly redisReplicaService: k8s.core.v1.Service;
    public readonly namespace: k8s.core.v1.Namespace;

    constructor(name: string, args: GuestbookArgs, opts?: pulumi.ComponentResourceOptions) {
        super("app:guestbook:Guestbook", name, {}, opts);

        const ns = new k8s.core.v1.Namespace(
            `${name}-ns`,
            { metadata: { name: args.namespace } },
            { parent: this },
        );
        this.namespace = ns;

        const nsName = ns.metadata.name;

        const redisMasterLabels = { app: "redis", role: "master", tier: "backend" };
        new k8s.apps.v1.Deployment(
            `${name}-redis-master`,
            {
                metadata: { namespace: nsName, name: "redis-master", labels: redisMasterLabels },
                spec: {
                    replicas: 1,
                    selector: { matchLabels: redisMasterLabels },
                    template: {
                        metadata: { labels: redisMasterLabels },
                        spec: {
                            containers: [
                                {
                                    name: "master",
                                    image: "redis:7-alpine",
                                    resources: {
                                        requests: { cpu: "50m", memory: "64Mi" },
                                        limits: { cpu: "200m", memory: "128Mi" },
                                    },
                                    ports: [{ name: "redis", containerPort: 6379 }],
                                },
                                {
                                    name: "redis-exporter",
                                    image: "oliver006/redis_exporter:v1.62.0",
                                    args: ["--redis.addr=redis://localhost:6379"],
                                    ports: [{ name: "metrics", containerPort: 9121 }],
                                    resources: {
                                        requests: { cpu: "20m", memory: "32Mi" },
                                        limits: { cpu: "100m", memory: "64Mi" },
                                    },
                                },
                            ],
                        },
                    },
                },
            },
            { parent: this },
        );

        this.redisMasterService = new k8s.core.v1.Service(
            `${name}-redis-master-svc`,
            {
                metadata: {
                    namespace: nsName,
                    name: "redis-master",
                    labels: { ...redisMasterLabels, "app.kubernetes.io/component": "redis-master" },
                },
                spec: {
                    ports: [
                        { name: "redis", port: 6379, targetPort: 6379 },
                        { name: "metrics", port: 9121, targetPort: 9121 },
                    ],
                    selector: redisMasterLabels,
                },
            },
            { parent: this },
        );

        const redisReplicaLabels = { app: "redis", role: "replica", tier: "backend" };
        new k8s.apps.v1.Deployment(
            `${name}-redis-replica`,
            {
                metadata: { namespace: nsName, name: "redis-replica", labels: redisReplicaLabels },
                spec: {
                    replicas: 2,
                    selector: { matchLabels: redisReplicaLabels },
                    template: {
                        metadata: { labels: redisReplicaLabels },
                        spec: {
                            containers: [
                                {
                                    name: "replica",
                                    image: "gcr.io/google_samples/gb-redisslave:v3",
                                    env: [{ name: "GET_HOSTS_FROM", value: "dns" }],
                                    resources: {
                                        requests: { cpu: "50m", memory: "64Mi" },
                                        limits: { cpu: "200m", memory: "128Mi" },
                                    },
                                    ports: [{ name: "redis", containerPort: 6379 }],
                                },
                                {
                                    name: "redis-exporter",
                                    image: "oliver006/redis_exporter:v1.62.0",
                                    args: ["--redis.addr=redis://localhost:6379"],
                                    ports: [{ name: "metrics", containerPort: 9121 }],
                                    resources: {
                                        requests: { cpu: "20m", memory: "32Mi" },
                                        limits: { cpu: "100m", memory: "64Mi" },
                                    },
                                },
                            ],
                        },
                    },
                },
            },
            { parent: this },
        );

        this.redisReplicaService = new k8s.core.v1.Service(
            `${name}-redis-replica-svc`,
            {
                metadata: {
                    namespace: nsName,
                    name: "redis-replica",
                    labels: { ...redisReplicaLabels, "app.kubernetes.io/component": "redis-replica" },
                },
                spec: {
                    ports: [
                        { name: "redis", port: 6379, targetPort: 6379 },
                        { name: "metrics", port: 9121, targetPort: 9121 },
                    ],
                    selector: redisReplicaLabels,
                },
            },
            { parent: this },
        );

        const frontendLabels = { app: "guestbook", tier: "frontend" };
        new k8s.apps.v1.Deployment(
            `${name}-frontend`,
            {
                metadata: { namespace: nsName, name: "frontend", labels: frontendLabels },
                spec: {
                    replicas: 2,
                    selector: { matchLabels: frontendLabels },
                    template: {
                        metadata: { labels: frontendLabels },
                        spec: {
                            containers: [
                                {
                                    name: "php-redis",
                                    image: "gcr.io/google-samples/gb-frontend:v5",
                                    env: [{ name: "GET_HOSTS_FROM", value: "dns" }],
                                    resources: {
                                        requests: { cpu: "100m", memory: "100Mi" },
                                        limits: { cpu: "300m", memory: "256Mi" },
                                    },
                                    ports: [{ name: "http", containerPort: 80 }],
                                },
                                {
                                    name: "apache-exporter",
                                    image: "lusotycoon/apache-exporter:v1.0.7",
                                    args: [
                                        "--scrape_uri=http://localhost/server-status?auto",
                                    ],
                                    ports: [{ name: "metrics", containerPort: 9117 }],
                                    resources: {
                                        requests: { cpu: "20m", memory: "32Mi" },
                                        limits: { cpu: "100m", memory: "64Mi" },
                                    },
                                },
                            ],
                        },
                    },
                },
            },
            { parent: this },
        );

        this.frontendService = new k8s.core.v1.Service(
            `${name}-frontend-svc`,
            {
                metadata: {
                    namespace: nsName,
                    name: "frontend",
                    labels: { ...frontendLabels, "app.kubernetes.io/component": "frontend" },
                },
                spec: {
                    type: args.frontendServiceType,
                    ports: [
                        { name: "http", port: 80, targetPort: 80 },
                        { name: "metrics", port: 9117, targetPort: 9117 },
                    ],
                    selector: frontendLabels,
                },
            },
            { parent: this },
        );

        this.registerOutputs({
            namespace: ns.metadata.name,
            frontendService: this.frontendService.metadata.name,
        });
    }
}
