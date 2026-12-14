// 物質Bの増減に沿って頂点を動かし、隣接セルとの差から照明用の法線を求める。
export const surfaceVertex = `
uniform sampler2D field;
uniform vec2 cell;
uniform float relief;
uniform bool ring;
uniform bool sphere;
varying vec3 surfaceNormal;
varying vec2 fieldUv;

float displacement(vec2 p) {
  // 球の極で経度ごとに高さが変わると頂点が離れて穴が開く。
  float fade = sphere ? smoothstep(0.0, 0.06, min(p.y, 1.0 - p.y)) : 1.0;
  return relief * fade * (texture2D(field, p).r - 0.5);
}

void main() {
  fieldUv = vec2(uv.x, 1.0 - uv.y);
  // 中央から成長する種をリングの手前上部に配置する。
  if (ring) fieldUv -= vec2(0.32, 0.25);
  vec2 du = vec2(cell.x, 0.0);
  vec2 dv = vec2(0.0, cell.y);
  vec2 slope = vec2(
    displacement(fieldUv + du) - displacement(fieldUv - du),
    displacement(fieldUv - dv) - displacement(fieldUv + dv)
  ) / (2.0 * cell);

  vec3 tangent = vec3(1.0, 0.0, 0.0);
  vec2 span = vec2(1.55);
  if (ring) {
    tangent = normalize(vec3(-position.y, position.x, 0.0));
    span = 6.283185 * vec2(length(position.xy), 0.28);
  } else if (sphere) {
    float a = uv.x * 6.283185;
    tangent = vec3(sin(a), 0.0, cos(a));
    span = 6.283185 * vec2(max(0.12, length(position.xz)), 0.45);
  }
  vec3 bitangent = cross(normal, tangent);
  slope /= span;
  surfaceNormal = normalMatrix * normalize(normal - tangent * slope.x - bitangent * slope.y);
  vec3 point = position + normal * displacement(fieldUv);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(point, 1.0);
}
`;

export const surfaceFragment = `
uniform sampler2D field;
uniform vec3 backgroundColor;
uniform vec3 materialColor;
varying vec3 surfaceNormal;
varying vec2 fieldUv;

void main() {
  vec3 n = normalize(surfaceNormal);
  vec3 key = normalize(vec3(-0.65, 0.8, 0.7));
  vec3 halfVector = normalize(key + vec3(0.0, 0.0, 1.0));
  float diffuse = max(dot(n, key), 0.0);
  float specular = pow(max(dot(n, halfVector), 0.0), 35.0);
  float rim = pow(1.0 - clamp(n.z, 0.0, 1.0), 3.0);
  vec3 pigment = mix(backgroundColor, materialColor, texture2D(field, fieldUv).r);
  vec3 lit = pigment * (0.20 + 0.96 * diffuse + 0.08 * n.y);
  lit += vec3(0.32 * specular) + vec3(0.12, 0.18, 0.22) * rim;
  gl_FragColor = vec4(lit, 1.0);
  #include <colorspace_fragment>
}
`;
