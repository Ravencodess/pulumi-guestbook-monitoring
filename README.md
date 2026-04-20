# Guestbook + Prometheus + Grafana (Pulumi)

Pulumi TypeScript program that deploys the Kubernetes guestbook app and adds Prometheus + Grafana on top.

## What it deploys

- `guestbook` namespace: redis-master (1), redis-replica (2), frontend (2, PHP). Each pod has a metrics sidecar:
  - frontend: `apache-exporter` on port 9117 (reads Apache `mod_status`)
  - redis-master / redis-replica: `redis-exporter` on port 9121
- `monitoring` namespace: `kube-prometheus-stack` Helm chart (Prometheus Operator, Prometheus, Grafana, kube-state-metrics, node-exporter).
- Three `ServiceMonitor` CRs so Prometheus scrapes the guestbook services.
- A Grafana dashboard shipped as a labelled ConfigMap (the chart's sidecar auto-loads it).

## Prereqs

- pulumi >= 3.120, node >= 20, kubectl, helm
- A working kube context (tested on kind)

## Deploy

```bash
npm install
pulumi login --local
pulumi stack init dev

pulumi config set namespaceGuestbook  guestbook
pulumi config set namespaceMonitoring monitoring
pulumi config set frontendServiceType ClusterIP      # or LoadBalancer / NodePort
pulumi config set grafanaServiceType  ClusterIP
pulumi config set --secret grafanaAdminPassword 'ChangeMe!123'

pulumi up
```

## Access

```bash
pulumi stack output
pulumi stack output grafanaAdminPasswordOut --show-secrets
```

On a cloud cluster the `guestbookUrl` / `grafanaUrl` outputs will have LB hostnames. On kind they fall back to port-forward commands:

```bash
kubectl -n guestbook  port-forward svc/frontend      8080:80
kubectl -n monitoring port-forward svc/prom-grafana  3000:80
```

Grafana login: `admin` / value of `grafanaAdminPasswordOut`.

## Verify scraping

```bash
kubectl -n monitoring port-forward svc/prom-kube-prometheus-stack-prometheus 9090:9090
```

Open http://localhost:9090/targets and check these are all `UP`:

- `serviceMonitor/monitoring/guestbook-frontend/0`
- `serviceMonitor/monitoring/guestbook-redis-master/0`
- `serviceMonitor/monitoring/guestbook-redis-replica/0`

Or from the CLI:

```bash
curl -s 'http://localhost:9090/api/v1/query?query=up%7Bservice%3D~%22frontend%7Credis-master%7Credis-replica%22%7D' | jq
```

Generate traffic and watch `apache_accesses_total` climb:

```bash
for i in $(seq 1 100); do curl -s http://localhost:8080/ >/dev/null; done
```

In Grafana open the dashboard `Guestbook - Application Metrics`.

## Teardown

```bash
pulumi destroy --yes
```

## Layout

```
index.ts                    stack entry
src/guestbook.ts            redis + frontend + sidecar exporters
src/monitoring.ts           kube-prometheus-stack Helm release
src/serviceMonitors.ts      ServiceMonitor CRs
dashboards/guestbook.json   Grafana dashboard
```

## Notes

- `serviceMonitorSelectorNilUsesHelmValues` is set to `false` so Prometheus picks up our ServiceMonitors (otherwise it would only watch ones with the chart's own label).
- The ServiceMonitors have `dependsOn: [release]` so they are only applied after the Helm chart installs the CRDs.
- Used `redis:7-alpine` for the master because the old `registry.k8s.io/redis:e2e` image uses Docker schema 1 which containerd 2.0 (in current kind) rejects.
