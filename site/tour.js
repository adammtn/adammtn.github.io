'use strict';

// Content is deliberately tied to the development guides, not released APIs.
const PROJECT_REPO = 'https://github.com/conceal-images/conceal';
const stages = [
  {
    id: 'apply', label: 'Apply a workload', kicker: 'KUBERNETES / SUBMIT', title: 'Start where you already are.',
    description: 'A Pod selects a RuntimeClass and an OCI image. Kubernetes schedules the Pod; kubelet subsequently checks image readiness and, when needed, issues CRI PullImage. Conceal plugs into that image path, not kubectl or the Kubernetes API server.',
    boundary: 'The RuntimeClass handler must match the runtime configuration. This proposed integration needs the matching development branches; a Pod manifest alone does not enable Conceal.',
    file: 'workload.yaml', code: '# Submit with: kubectl apply -f workload.yaml\napiVersion: v1\nkind: Pod\nmetadata:\n  name: sealed-workload\nspec:\n>>  runtimeClassName: kata-conceal\n  securityContext:\n    runAsUser: 1000\n    runAsGroup: 1000\n    supplementalGroupsPolicy: Strict\n  containers:\n    - name: app\n      image: registry.example.com/team/app:v1',
    source: 'README.md#configure-the-snapshotter-and-image-service', nodes: ['apply', 'kubelet'], edges: ['submit'], focus: [0, 100, 620, 340], packet: 'Pod manifest + RuntimeClass',
    handoff: 'Desired state becomes a CRI image request.', detail: 'The animation omits scheduling and sandbox lifecycle details. PullImage is a CRI call from kubelet, not a direct kubectl request.', facts: ['Caller|kubectl → API server → scheduler → kubelet', 'Image selection|Image reference, pull policy, and RuntimeClass', 'Status|Proposed integration · unmerged upstream']
  },
  {
    id: 'route', label: 'Route PullImage', kicker: 'NODE / IMAGE SERVICE', title: 'Give the pull a confidential path.',
    description: 'Kubelet sends image requests to Conceal’s CRI image-service wrapper. The wrapper resolves the runtime handler’s configured snapshotter. Conceal pulls go to the preparation worker; other snapshotters use containerd’s ordinary image service. Runtime requests still go to containerd.',
    boundary: 'RuntimeClassInImageCriApi carries the runtime handler on image requests. The wrapper and snapshotter share a node-local cache root.',
    file: 'kubelet configuration · excerpt', code: 'containerRuntimeEndpoint: unix:///run/containerd/containerd.sock\n>>imageServiceEndpoint: unix:///run/conceal/images.sock\nfeatureGates:\n>>  RuntimeClassInImageCriApi: true\n\n# RuntimeClass object, configured separately\n# metadata.name: kata-conceal\n# handler: kata-qemu-nvidia-gpu-snp-runtime-rs',
    source: 'README.md#configure-the-snapshotter-and-image-service', nodes: ['kubelet', 'images'], edges: ['pull'], focus: [175, 100, 580, 340], packet: 'CRI PullImage · image reference + runtime handler',
    handoff: 'One image endpoint. Handler-aware routing.', detail: 'The confidential route prepares all required layers before reporting a successful pull. A failed confidential preparation does not silently become an ordinary host-side pull.', facts: ['Image endpoint|Conceal CRI image-service wrapper', 'Runtime endpoint|containerd', 'Native handlers|Forwarded to containerd’s image service'],
    crio: {
      description: 'Kubelet talks to CRI-O. The proposed CRI-O adapter selects Conceal’s private prepared-image service for the chosen runtime handler. The service uses the same preparation worker and sealed storage. This path does not require a containerd daemon.',
      boundary: 'This requires the matching CRI-O development branch. prepared_image_socket is a proposed adapter setting, not a released upstream plugin API.',
      file: 'CRI-O runtime configuration · excerpt', code: '# Proposed settings in the matching CRI-O branch\n[crio.runtime.runtimes.kata-conceal]\n>>prepared_image_socket = "/run/conceal/prepared.sock"\n>>runtime_pull_image = false\n\n# Kubelet still needs RuntimeClassInImageCriApi.\n# Its image and runtime endpoints point to CRI-O.\n# See the branch guide for the full runtime entry.',
      source: 'docs/crio.md', nodes: ['kubelet', 'runtime', 'images'], edges: ['cri', 'adapter'], focus: [180, 95, 690, 350], packet: 'CRI PullImage → CRI-O adapter → private pull API',
      handoff: 'CRI-O selects the prepared-image service.', facts: ['Image endpoint|CRI-O', 'Private adapter|JSON POST /v1 over a Unix socket', 'Status|Experimental · matching CRI-O branch required']
    }
  },
  {
    id: 'authorize', label: 'Authorize the worker', kicker: 'PREPARATION ENVIRONMENT / AUTHORITY', title: 'Trust is checked before access.',
    description: 'The image service authenticates to Concealer over mutual TLS. Inside the preparation environment, the worker checks the caller’s measured image grants and current authorization before accessing the registry. In the Trustee profile, KBS provides authorization, certificate issuance, and descriptor signing.',
    boundary: 'The owner controls attestation policy and scoped resources. Vault and OpenBao are alternative worker authorities. A trusted host process is not a security assumption.',
    file: 'image-service process · shared TLS options', code: '# Add to the selected Conceal frontend command\n-prepare-url https://worker.example.com/prepare\n>>-prepare-ca /etc/conceal/worker-ca.crt\n>>-prepare-client-cert /etc/conceal/client.crt\n>>-prepare-client-key /etc/conceal/client.key\n-worker-public-key /etc/conceal/worker.pub\n\n# Provision worker authority and measured grants\n# using the matched Trustee development branch.',
    source: 'integration/README.md#build-and-deploy', nodes: ['images', 'worker', 'authority'], edges: ['prepare', 'authorize'], focus: [350, 0, 560, 480], packet: 'mTLS caller identity · current authorization',
    handoff: 'Identity and policy gate preparation.', detail: 'The preparation worker runs in a separate trusted environment from the workload. Approved attestation and owner-controlled policy protect access to credentials, signing operations, and storage-key resources.', facts: ['Host → worker|Authenticated preparation request', 'Worker → authority|Scoped authorization and attested resource access', 'Trust assumption|Confidential hardware + approved guest and policy']
  },
  {
    id: 'fetch', label: 'Fetch & verify', kicker: 'PREPARATION ENVIRONMENT / OCI SOURCE', title: 'Image plaintext stays inside the VM.',
    description: 'Concealer resolves the OCI manifest and config, fetches missing layers over verified TLS, and checks their digests and uncompressed DiffIDs. CDH can obtain private registry credentials and unwrap encrypted source-layer keys inside the guest.',
    boundary: 'The worker accepts ordinary and encrypted OCI images. Source authorization still needs a trusted manifest verifier: the selective pull path does not implement signature-verifying source policy rules.',
    file: 'Concealer guest configuration · excerpt', code: '# Inside the measured preparation environment\n# Private registry auth is retrieved through CDH.\n>>"registry_auth_resource": "kbs:///default/registry/auth"\n\n# Source processing inside the VM:\n# resolve selected platform and manifest\n# fetch missing source layers\n# verify OCI digests and uncompressed DiffIDs\n# decrypt encrypted source layers when authorized',
    source: 'concealer/README.md', nodes: ['registry', 'worker'], edges: ['fetch'], focus: [335, 0, 450, 490], packet: 'OCI manifest + missing layers · verified TLS',
    handoff: 'The registry serves the preparation environment.', detail: 'Source credentials and source-layer plaintext belong inside the trusted preparation boundary. The registry remains trusted with any unencrypted source layers it serves.', facts: ['Source|Ordinary or encrypted OCI images', 'Checks|TLS, layer digests, and uncompressed DiffIDs', 'Not supplied by this path|Signature-verifying source policy rules']
  },
  {
    id: 'seal', label: 'Convert & seal', kicker: 'PREPARATION ENVIRONMENT / LAYER FORMAT', title: 'Turn each layer into sealed backing.',
    description: 'For each missing layer, the worker builds an EROFS image on encrypted, authenticated scratch, seals it with LUKS2, and computes dm-verity over the sealed backing. A signed descriptor binds the image, layer order, backing identity, verity parameters, and key URI.',
    boundary: 'Output is always sealed, even when the source image was unencrypted. The host receives ciphertext and verification metadata; it does not need a usable layer key.',
    file: 'layer preparation · conceptual pipeline', code: '# Executed inside Concealer, not on the host\nverified layer tar\n  → EROFS image\n>>  → LUKS2 sealed backing\n>>  → dm-verity over header + ciphertext\n  → signed descriptor\n  → encrypted recovery record\n\n# Disposable scratch: dm-integrity + dm-crypt\n# Backing and descriptors are published over HTTPS.',
    source: 'ARCHITECTURE.md#prepare-the-image', nodes: ['worker', 'authority'], edges: ['authorize'], focus: [330, 0, 580, 490], packet: 'EROFS → LUKS2 → dm-verity → signed descriptor',
    handoff: 'A signed binding accompanies the ciphertext.', detail: 'Verity authenticates the sealed lower, including the LUKS header and ciphertext. Guest verification later binds the backing to the expected source image and ordered layer set.', facts: ['Filesystem|EROFS read-only lower', 'Confidentiality|LUKS2-sealed backing', 'Integrity binding|Signed descriptor + dm-verity root']
  },
  {
    id: 'register', label: 'Cache sealed layers', kicker: 'NODE / SEALED STORAGE', title: 'Pull completes when backing is ready.',
    description: 'The image-service wrapper verifies the worker responses, publishes sealed backing and descriptors, commits the snapshot chain, and registers the original OCI manifest and config in containerd. PullImage succeeds after local artifacts and image metadata are ready.',
    boundary: 'The host can see OCI metadata, references, digests, layer sizes, and signed descriptors. Conceal’s current design protects image-layer contents, not image identity or metadata privacy.',
    file: 'Conceal image-service command', code: 'conceal \\\n  -cri-image-socket /run/conceal/images.sock \\\n  -containerd-socket /run/containerd/containerd.sock \\\n  -snapshotter conceal \\\n  -native-snapshotter overlayfs \\\n>>  -root /var/lib/conceal \\\n  -prepare-url https://worker.example.com/prepare \\\n  -prepare-ca /etc/conceal/worker-ca.crt \\\n  -prepare-client-cert /etc/conceal/client.crt \\\n  -prepare-client-key /etc/conceal/client.key \\\n  -worker-public-key /etc/conceal/worker.pub',
    source: 'README.md#configure-the-snapshotter-and-image-service', nodes: ['worker', 'storage', 'images'], edges: ['publish', 'ready'], focus: [165, 115, 570, 360], packet: 'Ciphertext + signed descriptors + verified OCI metadata',
    handoff: 'Prepared artifacts become local readiness.', detail: 'The wrapper and snapshotter must use the same node-local cache root. Readiness is evaluated for the requested runtime’s snapshotter, even when native and confidential paths share an image record.', facts: ['Stored locally|Sealed backing, descriptors, encrypted recovery records', 'containerd metadata|Original OCI manifest and config', 'Pull completion|Required local artifacts are ready'],
    crio: {
      description: 'The prepared-image service verifies and durably registers the image in its local catalog, alongside sealed backing and descriptors. The matching CRI-O adapter reports readiness through CRI-O. The service uses containerd’s snapshot metadata library, without running a containerd daemon.',
      boundary: 'Only one process may own the cache metadata database. CRI-O’s local API still exposes image references, digests, and OCI configuration to the host.',
      file: 'Conceal prepared-image command', code: 'conceal \\\n>>  -prepared-socket /run/conceal/prepared.sock \\\n  -root /var/lib/conceal \\\n  -prepare-url https://worker.example.com/prepare \\\n  -prepare-ca /etc/conceal/worker-ca.crt \\\n  -prepare-client-cert /etc/conceal/client.crt \\\n  -prepare-client-key /etc/conceal/client.key \\\n  -worker-public-key /etc/conceal/worker.pub\n\n# Private, mode-0600 Unix socket.\n# Matching development branches required.', source: 'docs/crio.md', facts: ['Local catalog|Prepared image metadata and readiness', 'Shared machinery|Worker, sealed backing, and signed descriptors', 'containerd daemon|Not involved']
    }
  },
  {
    id: 'snapshot', label: 'Create from local backing', kicker: 'NODE / RUNTIME HANDOFF', title: 'The snapshotter meets the runtime.',
    description: 'CreateContainer resolves the prepared image locally. The containerd proxy snapshotter manages the prepared snapshot chain and supplies sealed backing for the workload VM. The Kata runtime passes the mount information to the guest during startup.',
    boundary: 'A missing or invalid lower fails locally. Container creation does not fall back to registry fetching or source unpacking. This path requires the matching Kata runtime and guest development branch.',
    file: 'containerd configuration · excerpts', code: '>>[proxy_plugins.conceal]\n  type = "snapshot"\n  address = "/run/conceal/snapshotter.sock"\n\n[plugins."io.containerd.cri.v1.images".runtime_platforms.kata-qemu-nvidia-gpu-snp-runtime-rs]\n>>  snapshotter = "conceal"\n\n# In the matching runtime handler entry:\n# snapshotter = "conceal"\n# sandboxer = "shim"\n# See guide for absolute shim path and ConfigPath.',
    source: 'README.md#configure-containerd-and-kata-containers', nodes: ['storage', 'runtime', 'guest'], edges: ['backing', 'start'], focus: [160, 100, 730, 390], packet: 'Local sealed lowers + private writable backing',
    handoff: 'Local artifacts are attached for the guest.', detail: 'The runtime path stays separate from the CRI image endpoint. Stock containerd 2.3.7 is used with the proposed Conceal and Kata integration; a public host pause-image record must be preloaded for this path.', facts: ['Image service|Prepares during PullImage', 'Snapshotter|Manages snapshots and prepared backing', 'Runtime|Delivers storage to the Kata workload VM'],
    crio: {
      description: 'The CRI-O adapter asks the prepared-image service to pin local sealed lowers and allocate or recover a private writable upper. It passes those mounts to the Kata shim through the existing Task API. CRI-O retains its native container metadata and an empty placeholder writable layer.',
      boundary: 'This is a private integration contract in development. It uses no containerd daemon, no shared filesystem, and no Sandbox API lifecycle change. The retained infra task uses the guest’s CoCo pause bundle.',
      file: 'private adapter request · illustrative JSON', code: '# POST /v1 over the private Unix socket\n{\n>>  "operation": "prepare",\n  "image": "<ready image reference>",\n  "container_id": "<64 lowercase hex characters>"\n}\n\n# Guest policy must allow its built-in pause bundle.\n# Kata configuration: shared_fs = "none"\n# Adapter schema is experimental.', source: 'docs/crio.md#experimental-local-contract', facts: ['prepare|Pins local lowers and allocates a private upper', 'Kata handoff|Existing Task API', 'Infra task|Guest-resident CoCo pause bundle']
    }
  },
  {
    id: 'unlock', label: 'Verify & unlock', kicker: 'WORKLOAD VM / ATTESTED USE', title: 'Each guest earns access independently.',
    description: 'The Kata guest verifies the signed descriptors and ordered layer set. With owner-authorized key release, it constructs dm-verity over the sealed lower, unlocks LUKS read-only, and mounts EROFS. OverlayFS adds a private encrypted ext4 upper for this container.',
    boundary: 'Local backing removes source preparation from startup. The key broker may still be required to release destination keys. Hardware-backed host protection depends on approved confidential VMs and policy.',
    file: 'guest startup · conceptual checks', code: '# In the approved Kata workload guest\nverify descriptor signatures\nverify expected manifest and layer ordering\n>>request authorized layer keys through CDH\nconstruct dm-verity over sealed lower\nunlock LUKS read-only → mount EROFS\ncreate private LUKS2-backed ext4 upper\n>>mount OverlayFS → start workload\n\n# Usable storage keys stay in trusted boundaries.',
    source: 'ARCHITECTURE.md#start-the-workload', nodes: ['guest', 'authority'], edges: ['keys'], focus: [545, 0, 370, 490], packet: 'Attestation + scoped key release → verified guest mounts',
    handoff: 'The guest verifies before returning image data.', detail: 'Sharing encrypted read-only backing does not grant another guest access. Each workload VM must satisfy the owner’s key-release and guest-verification policy.', facts: ['Read-only layers|Shared encrypted backing, independently verified', 'Writable upper|Private encrypted backing per container', 'Still external at startup|Key broker, when destination key release is needed']
  },
  {
    id: 'reuse', label: 'Reuse sealed layers', kicker: 'NODE / CACHE REUSE', title: 'The next workload starts with less work.',
    description: 'A ready digest-pinned pull can complete from local state while the registry and preparation worker are offline. Across manifests, the worker can reuse backing for the same verified DiffID within an authorized sharing domain, key generation, and layer format, then sign a descriptor for the new manifest.',
    boundary: 'An exact ready-image cache hit differs from preparing a new manifest with reusable layers. New preparation can still need the worker and authority. Workload startup may still need key release.',
    file: 'cache behavior · conceptual decisions', code: 'ready digest-pinned image?\n>>  return local readiness\n  # no registry or preparation-worker request\n\nnew manifest with reusable verified layers?\n  authorize source and sharing domain\n  reuse eligible sealed backing\n  sign descriptors bound to the new manifest\n\n# Reuse stays within domain + generation + format.',
    source: 'ARCHITECTURE.md#reuse-sealed-layers', nodes: ['kubelet', 'images', 'storage', 'guest'], edges: ['pull', 'ready', 'backing'], focus: [170, 105, 720, 385], packet: 'Ready pinned image → local backing; keys may still be remote',
    handoff: 'Reuse ciphertext. Verify in every guest.', detail: 'Preparation is amortized across authorized workloads on the same node. This animation represents logical reuse and makes no startup-time or throughput claim.', facts: ['Exact pinned-image hit|Can avoid registry and worker', 'Cross-manifest reuse|Worker validates eligibility and binds new descriptors', 'Guest isolation|Separate encrypted writable upper per container']
  },
  {
    id: 'lifecycle', label: 'Release & reclaim', kicker: 'NODE / IMAGE LIFECYCLE', title: 'Image removal and cache GC are distinct.',
    description: 'The containerd wrapper forwards inventory, filesystem information, and image removal to containerd. Snapshot cleanup reclaims unused private uppers. Cached sealed lowers require separate garbage collection after their last reference is released.',
    boundary: 'Removing an image record is not a promise that every sealed cache file has been deleted. Cache lifetime and active container references must be accounted for separately.',
    file: 'CRI image-service wrapper · behavior', code: 'ListImages    → containerd\nStreamImages  → containerd\nImageFsInfo   → containerd\n>>RemoveImage   → containerd\n\nsnapshot cleanup → reclaim unused private uppers\nsealed lower GC  → separate cache collection\n\n# Image records and cached backing have\n# different lifetimes.',
    source: 'ARCHITECTURE.md#scratch-and-sealed-storage', nodes: ['images', 'storage', 'runtime'], edges: ['ready'], focus: [175, 100, 690, 375], packet: 'Image references · active pins · private upper cleanup',
    handoff: 'Track image metadata and backing lifetimes.', detail: 'The tour describes the current development architecture. Production work also needs the accounting, recovery, authorization, and garbage-collection requirements documented in the integration guides.', facts: ['Inventory and removal|Delegated to containerd', 'Unused private uppers|Reclaimed by snapshot cleanup', 'Cached sealed lowers|Separate garbage collection required'],
    crio: {
      description: 'The private prepared-image API exposes status, list, release, and remove. release drops the container pin and unused upper; remove drops unused catalog metadata while retaining cached lower backing. These operations do not contact the preparation worker.',
      boundary: 'This experimental adapter still needs production accounting, garbage collection, crash-consistent catalog updates, and agreement on the external API.',
      file: 'private prepared-image API · operations', code: 'status   → local readiness + OCI config\nlist     → ready image inventory\n>>release  → container pin + unused upper\n>>remove   → unused catalog metadata\n\n# Cached sealed lowers are retained.\n# Only pull may contact the preparation worker.\n# Experimental contract, not an upstream API.', source: 'docs/crio.md#experimental-local-contract', facts: ['release|Drops container pin and unused upper', 'remove|Drops unused image metadata, retains cached lowers', 'Remaining work|Accounting, GC, crash consistency, API agreement']
    }
  }
];

// The main tour says one thing at a time; the full explanation stays in Inspect.
const briefs = {
  apply: ['Apply your workload', 'Choose an image and a RuntimeClass. Kubernetes sends the workload to a node.', 'kubectl apply -f workload.yaml'],
  route: ['Kubelet requests the image', 'Conceal’s image wrapper routes the pull to the preparation environment.', 'CRI PullImage(image, runtime_handler)'],
  authorize: ['Check who may prepare it', 'The preparation environment checks the caller’s identity and owner-controlled authorization.', 'Authenticate caller → check image grants'],
  fetch: ['Fetch inside the TEE', 'Concealer fetches and verifies the image. Source-layer plaintext stays off the host.', 'Registry → preparation environment'],
  seal: ['Prepare and seal each layer', 'Concealer builds read-only EROFS layers, encrypts them, and obtains signed descriptors.', 'EROFS → LUKS2 → dm-verity + signed descriptor'],
  register: ['Store encrypted backing locally', 'Conceal publishes sealed layers and image metadata. The pull can now complete.', 'Sealed backing + descriptors → node cache'],
  snapshot: ['Create from local backing', 'The snapshotter supplies prepared backing to Kata. No image download happens here.', 'Local snapshots → Kata workload VM'],
  unlock: ['Verify and unlock in the guest', 'The trusted guest verifies the layers and obtains authorized keys. Each container gets a private encrypted upper.', 'Verify → release keys → mount → run'],
  reuse: ['Reuse the prepared image', 'A ready, digest-pinned image can use local backing. Guest startup may still need the key broker.', 'Next workload → same sealed lowers + private upper'],
  lifecycle: ['Release what is no longer used', 'Cleanup releases unused writable backing. Removing image metadata does not delete the sealed-layer cache.', 'Release container → reclaim unused upper']
};
const crioBriefs = {
  route: ['Kubelet requests the image', 'The proposed CRI-O adapter routes the pull to Conceal’s prepared-image service.', 'CRI-O → private Conceal pull API'],
  register: ['Store encrypted backing locally', 'The prepared-image service records local readiness. No containerd daemon is involved.', 'Sealed backing + descriptors → local catalog'],
  snapshot: ['Create from local backing', 'The CRI-O adapter pins sealed lowers and allocates a private upper, then passes them to Kata.', 'Prepared-image service → Kata workload VM'],
  lifecycle: ['Release what is no longer used', 'The adapter releases the container pin and unused upper. Sealed lowers remain cached.', 'release → container pin + unused upper']
};

const nodes = [
  ['apply', 25, 167, '⌘', 'kubectl apply', 'Kubernetes API'],
  ['kubelet', 215, 167, '▦', 'Kubelet', 'CRI client'],
  ['images', 405, 167, '◈', 'Image service', 'Conceal on the node'],
  ['runtime', 665, 167, '▣', 'containerd', 'runtime + snapshotter'],
  ['worker', 405, 350, '◇', 'Concealer', 'preparation environment', true],
  ['storage', 215, 350, '▤', 'Sealed storage', 'encrypted backing'],
  ['guest', 665, 350, '✳', 'Kata guest', 'workload VM', true],
  ['registry', 405, 30, '▥', 'OCI registry', 'source images'],
  ['authority', 665, 30, '✧', 'Owner services', 'KBS + worker authority']
];
const edges = [
  ['submit', 'M180 205 H215'], ['pull', 'M370 205 H405'],
  ['cri', 'M292 167 V135 H742 V167'], ['adapter', 'M665 205 H560'],
  ['prepare', 'M482 243 V350'], ['authorize', 'M560 385 H600 V105 H665'],
  ['fetch', 'M460 106 V150 H580 V305 H510 V350'],
  ['publish', 'M405 388 H370'], ['ready', 'M292 350 V293 H440 V243'],
  ['backing', 'M370 405 H665'], ['start', 'M742 243 V350'], ['keys', 'M775 106 V350']
];
const nodeStage = {apply: 0, kubelet: 1, images: 1, authority: 2, registry: 3, worker: 4, storage: 5, runtime: 6, guest: 7};
const $ = (id) => document.getElementById(id);
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
let runtime = 'containerd', index = 0, fullMap = false, playing = false, playTimer, frame;
let currentBox = [0, 0, 920, 500];
const svg = $('architecture');
const ns = 'http://www.w3.org/2000/svg';
function svgElement(tag, attributes = {}, text) {
  const element = document.createElementNS(ns, tag);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  if (text !== undefined) element.textContent = text;
  return element;
}
function drawMap() {
  svg.replaceChildren();
  const title = svgElement('title', {}, 'Proposed Conceal integration — not merged upstream');
  svg.append(title, svgElement('rect', {x: 195, y: 120, width: 650, height: 345, rx: 12, class: 'zone'}));
  svg.append(svgElement('text', {x: 210, y: 145, class: 'zone-label'}, 'NODE / HOST SOFTWARE IS UNTRUSTED'));
  // Physical placement is distinct from trust: VMs live on an untrusted node.
  for (const [x, label] of [[393, 'PREPARATION'], [653, 'WORKLOAD']]) {
    svg.append(svgElement('rect', {x, y: 310, width: 179, height: 145, rx: 10, class: 'trust-boundary'}));
    svg.append(svgElement('text', {x: x + 89.5, y: 326, class: 'trust-label', 'text-anchor': 'middle'}, label === 'PREPARATION' ? 'TRUSTED ENVIRONMENT' : 'TRUSTED VM'));
    svg.append(svgElement('text', {x: x + 89.5, y: 340, class: 'trust-role', 'text-anchor': 'middle'}, label));
    svg.append(svgElement('text', {x: x + 89.5, y: 444, class: 'trust-role', 'text-anchor': 'middle'}, 'PLAINTEXT + USABLE KEYS'));
  }
  svg.append(svgElement('rect', {x: 653, y: 5, width: 179, height: 115, rx: 10, class: 'trust-boundary owner-boundary'}));
  svg.append(svgElement('text', {x: 742.5, y: 22, class: 'trust-label', 'text-anchor': 'middle'}, 'TRUSTED / OWNER-CONTROLLED'));
  svg.append(svgElement('text', {x: 742.5, y: 116, class: 'trust-role', 'text-anchor': 'middle'}, 'POLICY + AUTHORITY SECRETS'));
  for (const [id, d] of edges) svg.append(svgElement('path', {id: `edge-${id}`, d, class: 'edge'}));
  svg.append(svgElement('text', {x: 445, y: 485, class: 'ciphertext-label', 'text-anchor': 'middle'}, 'HOST-VISIBLE STORAGE: CIPHERTEXT + METADATA'));
  for (const [id, x, y, icon, name, subtitle, trusted] of nodes) {
    const group = svgElement('g', {id: `node-${id}`, transform: `translate(${x} ${y})`, class: `node${trusted ? ' trusted' : ''}`, role: 'button', tabindex: '0', 'aria-label': `Explore ${name}`});
    group.append(svgElement('rect', {width: 155, height: 76, rx: 7}));
    group.append(svgElement('text', {x: 12, y: 27, class: 'node-icon', 'aria-hidden': 'true'}, icon));
    group.append(svgElement('text', {x: 12, y: 48, class: 'node-name'}, name));
    group.append(svgElement('text', {x: 12, y: 64, class: 'node-subtitle'}, subtitle));
    const activate = () => {stop(); go(nodeStage[id]);};
    group.addEventListener('click', activate);
    group.addEventListener('keydown', (event) => {if (event.key === 'Enter' || event.key === ' ') {event.preventDefault(); activate();}});
    svg.append(group);
  }
  svg.append(svgElement('g', {id: 'packets', 'aria-hidden': 'true'}));
}
function stage() {return {...stages[index], ...(runtime === 'crio' ? stages[index].crio : {})};}
function animateCamera(target) {
  cancelAnimationFrame(frame);
  const from = [...currentBox], start = performance.now();
  function tick(now) {
    const t = reduceMotion.matches ? 1 : Math.min((now - start) / 700, 1);
    const eased = 1 - (1 - t) ** 3;
    currentBox = target.map((value, i) => from[i] + (value - from[i]) * eased);
    svg.setAttribute('viewBox', currentBox.join(' '));
    if (t < 1) frame = requestAnimationFrame(tick);
  }
  frame = requestAnimationFrame(tick);
}
function drawPackets(activeEdges) {
  $('packets').replaceChildren();
  if (reduceMotion.matches) return;
  for (const [i, id] of activeEdges.entries()) {
    const circle = svgElement('circle', {r: 3, class: 'packet'});
    const animation = svgElement('animateMotion', {dur: '3s', repeatCount: 'indefinite', begin: `${i * -.8}s`, path: $(`edge-${id}`).getAttribute('d')});
    circle.append(animation); $('packets').append(circle);
  }
}
function renderCode(code) {
  $('config-code').replaceChildren();
  for (const raw of code.split('\n')) {
    const line = document.createElement('span');
    line.className = 'code-line' + (raw.startsWith('>>') ? ' highlight' : '') + (raw.trim().startsWith('#') ? ' code-comment' : '');
    line.textContent = raw.replace(/^>>/, '');
    $('config-code').append(line);
  }
}
function updateHash() {
  // replaceState keeps exploration from filling browser history with every click.
  history.replaceState(null, '', `#tour/${runtime}/${stages[index].id}`);
}
function render(updateUrl = true) {
  const s = stage();
  const [title, summary, command] = (runtime === 'crio' && crioBriefs[s.id]) || briefs[s.id];
  for (const [id, value] of Object.entries({'scene-label': s.kicker, 'stage-title': title, 'stage-brief': summary, 'stage-command': command, 'stage-description': s.description, 'stage-boundary': s.boundary, 'config-heading': s.file, 'packet-label': s.packet, 'handoff-title': s.handoff, 'handoff-description': s.detail, 'progress-label': s.label})) $(id).textContent = value;
  $('stage-source').href = `${PROJECT_REPO}/blob/main/${s.source}`;
  $('step-counter').textContent = `${String(index + 1).padStart(2, '0')} / ${stages.length}`;
  $('integration-note').textContent = runtime === 'containerd' ? 'Image-service wrapper + proxy snapshotter' : 'CRI-O adapter + prepared-image service';
  $('previous').disabled = index === 0;
  $('next').disabled = index === stages.length - 1;
  renderCode(s.code);
  $('handoff-facts').replaceChildren();
  for (const fact of s.facts) {
    const [term, definition] = fact.split('|');
    const dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = term; dd.textContent = definition;
    $('handoff-facts').append(dt, dd);
  }
  for (const button of document.querySelectorAll('[data-stage]')) {
    if (Number(button.dataset.stage) === index) button.setAttribute('aria-current', 'step');
    else button.removeAttribute('aria-current');
  }
  for (const button of document.querySelectorAll('[data-runtime]')) button.setAttribute('aria-pressed', String(button.dataset.runtime === runtime));
  $('node-runtime').querySelector('.node-name').textContent = runtime === 'crio' ? 'CRI-O' : 'containerd';
  $('node-runtime').querySelector('.node-subtitle').textContent = runtime === 'crio' ? 'proposed adapter' : 'runtime + snapshotter';
  $('node-runtime').setAttribute('aria-label', `Explore ${runtime === 'crio' ? 'CRI-O adapter' : 'containerd runtime and snapshotter'}`);
  for (const [id] of nodes) {
    const active = s.nodes.includes(id);
    $(`node-${id}`).classList.toggle('active', active);
    $(`node-${id}`).classList.toggle('muted', !active);
  }
  for (const [id] of edges) $(`edge-${id}`).classList.toggle('active', s.edges.includes(id));
  drawPackets(s.edges);
  animateCamera(fullMap ? [0, 0, 920, 500] : s.focus);
  $('announcement').textContent = `Stage ${index + 1} of ${stages.length}: ${s.label}. ${runtime === 'crio' ? 'CRI-O' : 'containerd'} proposed integration, unmerged upstream.`;
  if (updateUrl) updateHash();
  if (matchMedia('(max-width: 760px)').matches) {
    const activeButton = document.querySelector('[aria-current="step"]');
    // Scroll only the chapter strip; never pull the whole document on render.
    $('chapters').scrollTo({left: activeButton.offsetLeft - $('chapters').offsetLeft - 12, behavior: reduceMotion.matches ? 'instant' : 'smooth'});
  }
}
function focusInspection() {
  const inspection = $('inspect-step');
  if (!inspection.open) return;
  inspection.querySelector('summary').focus({preventScroll: true});
  inspection.scrollIntoView({block: 'start', behavior: reduceMotion.matches ? 'instant' : 'smooth'});
}
function go(next) {
  index = Math.max(0, Math.min(stages.length - 1, next));
  render();
  if (!playing) focusInspection();
}
function stop() {playing = false; clearTimeout(playTimer); $('play').textContent = '▶ Play tour'; $('play').setAttribute('aria-label', 'Play guided tour');}
const stageSeconds = {
  apply: 4, route: 4, authorize: 8, fetch: 5, seal: 8,
  register: 5, snapshot: 5, unlock: 8, reuse: 5, lifecycle: 4
};
function schedule() {
  playTimer = setTimeout(() => {if (index === stages.length - 1) {stop(); return;} go(index + 1); schedule();}, stageSeconds[stages[index].id] * 1000);
}
function selectTab(name, focus = false) {
  for (const tab of ['config', 'handoff']) {
    const selected = name === tab;
    $(`${tab}-tab`).setAttribute('aria-selected', String(selected));
    $(`${tab}-tab`).tabIndex = selected ? 0 : -1;
    $(`${tab}-view`).hidden = !selected;
  }
  if (focus) $(`${name}-tab`).focus();
}
for (const [i, s] of stages.entries()) {
  const li = document.createElement('li'), button = document.createElement('button'), number = document.createElement('span');
  number.textContent = String(i + 1).padStart(2, '0');
  button.dataset.stage = i; button.append(number, document.createTextNode(s.label));
  button.addEventListener('click', () => {stop(); go(i);}); li.append(button); $('chapters').append(li);
}
for (const button of document.querySelectorAll('[data-runtime]')) button.addEventListener('click', () => {stop(); runtime = button.dataset.runtime; render(); focusInspection();});
$('inspect-step').addEventListener('toggle', () => {if ($('inspect-step').open) stop();});
$('previous').addEventListener('click', () => {stop(); go(index - 1);});
$('next').addEventListener('click', () => {stop(); go(index + 1);});
$('overview').addEventListener('click', () => {fullMap = !fullMap; $('overview').setAttribute('aria-pressed', String(fullMap)); $('overview').textContent = fullMap ? 'Focus stage' : 'Full trust map'; render(false);});
$('play').addEventListener('click', () => {if (playing) {stop(); return;} if (index === stages.length - 1) go(0); playing = true; $('play').textContent = 'Ⅱ Pause tour'; $('play').setAttribute('aria-label', 'Pause guided tour'); schedule();});
for (const name of ['config', 'handoff']) {
  $(`${name}-tab`).addEventListener('click', () => selectTab(name));
  $(`${name}-tab`).addEventListener('keydown', (event) => {
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
      event.preventDefault(); selectTab(event.key === 'Home' ? 'config' : event.key === 'End' ? 'handoff' : name === 'config' ? 'handoff' : 'config', true);
    }
  });
}
function readHash() {
  const match = location.hash.match(/^#tour\/(containerd|crio)\/([a-z-]+)$/);
  if (!match) return;
  const found = stages.findIndex((s) => s.id === match[2]);
  if (found < 0) return;
  runtime = match[1]; index = found;
}
window.addEventListener('hashchange', () => {stop(); readHash(); render(false); focusInspection();});
document.addEventListener('visibilitychange', () => {if (document.hidden) stop();});
reduceMotion.addEventListener('change', () => {stop(); render(false);});
drawMap(); readHash(); render(false);
if (location.hash.startsWith('#tour/')) requestAnimationFrame(() => $('explorer').scrollIntoView());
