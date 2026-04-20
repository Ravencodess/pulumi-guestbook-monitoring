import * as pulumi from "@pulumi/pulumi";
import * as fs from "fs";
import * as path from "path";
import * as k8s from "@pulumi/kubernetes";
import { Guestbook } from "./src/guestbook";
import { Monitoring } from "./src/monitoring";
import { ServiceMonitors } from "./src/serviceMonitors";

const cfg = new pulumi.Config();
const guestbookNs = cfg.get("namespaceGuestbook") ?? "guestbook";
const monitoringNs = cfg.get("namespaceMonitoring") ?? "monitoring";
const frontendServiceType = cfg.get("frontendServiceType") ?? "LoadBalancer";
const grafanaServiceType = cfg.get("grafanaServiceType") ?? "LoadBalancer";
const grafanaAdminPassword = cfg.getSecret("grafanaAdminPassword") ?? pulumi.secret("admin");

const gb = new Guestbook("guestbook", {
    namespace: guestbookNs,
    frontendServiceType,
});

const mon = new Monitoring("monitoring", {
    namespace: monitoringNs,
    grafanaAdminPassword,
    grafanaServiceType,
});

new ServiceMonitors("guestbook-sm", {
    monitoringNamespace: mon.namespace.metadata.name,
    guestbookNamespace: gb.namespace.metadata.name,
    releaseLabel: mon.releaseName,
    dependsOn: [mon.release],
});

const dashboardJson = fs.readFileSync(
    path.join(__dirname, "dashboards", "guestbook.json"),
    "utf-8",
);
new k8s.core.v1.ConfigMap(
    "guestbook-dashboard",
    {
        metadata: {
            name: "guestbook-dashboard",
            namespace: mon.namespace.metadata.name,
            labels: { grafana_dashboard: "1" },
        },
        data: { "guestbook.json": dashboardJson },
    },
    { dependsOn: [mon.release] },
);

const frontendLbHost = gb.frontendService.status.loadBalancer.apply(
    (lb) => lb?.ingress?.[0]?.hostname ?? lb?.ingress?.[0]?.ip,
);
const grafanaSvc = k8s.core.v1.Service.get(
    "grafana-svc-lookup",
    pulumi.interpolate`${mon.namespace.metadata.name}/${mon.grafanaServiceName}`,
    { dependsOn: [mon.release] },
);
const grafanaLbHost = grafanaSvc.status.loadBalancer.apply(
    (lb) => lb?.ingress?.[0]?.hostname ?? lb?.ingress?.[0]?.ip,
);

export const guestbookNamespace = gb.namespace.metadata.name;
export const monitoringNamespace = mon.namespace.metadata.name;
export const guestbookUrl = pulumi.all([frontendLbHost, gb.namespace.metadata.name]).apply(
    ([host, ns]) =>
        host
            ? `http://${host}`
            : `kubectl -n ${ns} port-forward svc/frontend 8080:80  (then http://localhost:8080)`,
);
export const grafanaUrl = pulumi.all([grafanaLbHost, mon.namespace.metadata.name, mon.grafanaServiceName]).apply(
    ([host, ns, svc]) =>
        host
            ? `http://${host}`
            : `kubectl -n ${ns} port-forward svc/${svc} 3000:80  (then http://localhost:3000)`,
);
export const grafanaAdminUser = "admin";
export const grafanaAdminPasswordOut = grafanaAdminPassword;
export const prometheusPortForwardCmd = pulumi.interpolate`kubectl -n ${mon.namespace.metadata.name} port-forward svc/${mon.prometheusServiceName} 9090:9090`;
