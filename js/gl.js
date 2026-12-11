// gl.js
// Thin wrappers around the raw WebGL calls: compiling programs, uploading
// interleaved vertex buffers, and the depth texture used by the shadow pass.

export const VERTEX_STRIDE = 11; // position(3) + normal(3) + color(3) + uv(2)

export function createShader(gl, type, source, label) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    const numbered = source.split('\n').map((line, i) => `${i + 1}: ${line}`).join('\n');
    throw new Error(`Could not compile ${label}:\n${log}\n\n${numbered}`);
  }
  return shader;
}

export function createProgram(gl, vertexSource, fragmentSource, label = 'program') {
  const program = gl.createProgram();
  gl.attachShader(program, createShader(gl, gl.VERTEX_SHADER, vertexSource, `${label}.vert`));
  gl.attachShader(program, createShader(gl, gl.FRAGMENT_SHADER, fragmentSource, `${label}.frag`));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`Could not link ${label}: ${gl.getProgramInfoLog(program)}`);
  }

  // Collect uniform locations once, so draw calls can just index by name.
  const uniforms = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(program, i);
    uniforms[info.name.replace('[0]', '')] = gl.getUniformLocation(program, info.name);
  }
  return { program, uniforms };
}

// Builds a VAO from plain arrays produced by the geometry Builder.
export function createMesh(gl, data) {
  const vertexCount = data.positions.length / 3;
  const interleaved = new Float32Array(vertexCount * VERTEX_STRIDE);
  const uvs = data.uvs;
  for (let i = 0; i < vertexCount; i++) {
    const o = i * VERTEX_STRIDE;
    interleaved[o + 0] = data.positions[i * 3 + 0];
    interleaved[o + 1] = data.positions[i * 3 + 1];
    interleaved[o + 2] = data.positions[i * 3 + 2];
    interleaved[o + 3] = data.normals[i * 3 + 0];
    interleaved[o + 4] = data.normals[i * 3 + 1];
    interleaved[o + 5] = data.normals[i * 3 + 2];
    interleaved[o + 6] = data.colors[i * 3 + 0];
    interleaved[o + 7] = data.colors[i * 3 + 1];
    interleaved[o + 8] = data.colors[i * 3 + 2];
    interleaved[o + 9] = uvs ? uvs[i * 2 + 0] : 0;
    interleaved[o + 10] = uvs ? uvs[i * 2 + 1] : 0;
  }

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, interleaved, gl.STATIC_DRAW);

  const stride = VERTEX_STRIDE * 4;
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 24);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 2, gl.FLOAT, false, stride, 36);

  const ibo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(data.indices), gl.STATIC_DRAW);

  gl.bindVertexArray(null);
  return { vao, indexCount: data.indices.length, vertexCount };
}

export function createTexture(gl, image, { repeat = true, mipmap = true } = {}) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  // Flip so uv (0,0) is the bottom left of the image, which is the
  // convention the sign and the bay number decals are built around.
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  const filter = mipmap ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR;
  if (mipmap) gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return texture;
}

// Colour attachment is not needed: we only sample depth, so the framebuffer
// holds a depth texture alone. Comparison mode lets the shader ask "is this
// fragment closer than the stored depth?" in one texture fetch.
export function createShadowTarget(gl, size) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, size, size, 0,
    gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);

  const framebuffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, texture, 0);
  gl.drawBuffers([gl.NONE]);
  gl.readBuffer(gl.NONE);

  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (status !== gl.FRAMEBUFFER_COMPLETE) {
    throw new Error(`Shadow framebuffer is not complete (0x${status.toString(16)})`);
  }
  return { framebuffer, texture, size };
}
