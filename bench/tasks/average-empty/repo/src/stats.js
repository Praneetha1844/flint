export function average(nums) {
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

export function max(nums) {
  return Math.max(...nums);
}
