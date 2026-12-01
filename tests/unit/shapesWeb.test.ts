import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

// Silhouettes and Edges & angles are phone only. In a browser the pieces shared with the phone read their outlines from the two
// .web files below, which answer with the plain sharp square and load no shape engine and no SVG.
const exportsOf = (path: string) =>
  [...readFileSync(path, 'utf8').matchAll(/^export (?:async )?(?:function|const|interface|type|class) (\w+)/gm)]
    .map((match) => match[1])
    .sort();

describe('shapeContext.web.tsx', () => {
  const source = readFileSync('src/hooks/shapeContext.web.tsx', 'utf8');

  it('exports what shapeContext.tsx exports', () => {
    const phone = exportsOf('src/hooks/shapeContext.tsx');
    assert.ok(phone.includes('useShape') && phone.includes('useShapes') && phone.includes('ShapeProvider'));
    assert.deepEqual(exportsOf('src/hooks/shapeContext.web.tsx'), phone);
  });

  it('reads, saves and syncs nothing: the outlines chosen on the phone are left alone', () => {
    assert.doesNotMatch(source, /AsyncStorage|saveShapes|patchCachedProfile|useAuth|useState|useEffect/);
  });
});

describe('Shaped.web.tsx', () => {
  const source = readFileSync('src/components/shapes/Shaped.web.tsx', 'utf8');

  it('exports what Shaped.tsx exports', () => {
    assert.deepEqual(exportsOf('src/components/shapes/Shaped.web.tsx'), exportsOf('src/components/shapes/Shaped.tsx'));
  });

  it('is a plain View and Pressable: no outline engine, no SVG', () => {
    assert.doesNotMatch(source, /^import .*(react-native-svg|shapeGeometry|shapeContext)/m);
    assert.match(source, /<View \{\.\.\.rest\} \/>/);
    assert.match(source, /<Pressable \{\.\.\.rest\} \/>/);
  });
});

describe('the browser pages', () => {
  it('have no outline provider and no theme or outline sections', () => {
    assert.doesNotMatch(readFileSync('src/app/_layout.web.tsx', 'utf8'), /ShapeProvider|shapeContext/);
    const me = readFileSync('src/app/(tabs)/me.web.tsx', 'utf8');
    assert.doesNotMatch(me, /AccentSection|SilhouettesSection|EdgesSection|ColorWheel|shapeContext/);
  });
});
