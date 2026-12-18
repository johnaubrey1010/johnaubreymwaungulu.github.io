import assert from "node:assert/strict";
import { test } from "node:test";
import { checkJpeg } from "../worker/jpeg.mjs";
import { RequestError } from "../worker/errors.mjs";

// A real 2×2 baseline libjpeg export.
const jpeg = Buffer.from("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/2wBDAQMDAwQDBAgEBAgQCwkLEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBD/wAARCAACAAIDAREAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAAB//EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAVAQEBAAAAAAAAAAAAAAAAAAAGCP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/ABo7So//2Q==", "base64");
function reject(bytes) {
  assert.throws(() => checkJpeg(bytes), error => error instanceof RequestError && error.status === 400);
}

test("Baseline JPEG accepts the original with or without JFIF", () => {
  checkJpeg(new Uint8Array(jpeg));
  checkJpeg(Buffer.concat([jpeg.subarray(0,2), jpeg.subarray(20)]));
});

test("JPEG rejects incomplete files, metadata, comments, unknown formats and trailing bytes", () => {
  for (let length = 0; length < jpeg.length; length++) reject(jpeg.subarray(0, length));
  reject(Buffer.from("RIFFxxxxWEBP"));
  reject(Buffer.concat([jpeg, Buffer.from("footer")]));
  for (const marker of [0xe1,0xe2,0xfe]) {
    reject(Buffer.concat([jpeg.subarray(0,20), Buffer.from([255,marker,0,8]), Buffer.from("Exif\0\0"), jpeg.subarray(20)]));
  }
});

test("JPEG rejects invalid dimensions, precision, progressive encoding and broken segment lengths", () => {
  const frame = jpeg.indexOf(Buffer.from([0xff,0xc0]));
  for (const [offset, value] of [[1,0xc2],[2,0xff],[4,12],[5,8],[7,8],[6,0],[8,0]]) {
    const changed = Buffer.from(jpeg);
    changed[frame + offset] = value;
    reject(changed);
  }
});
