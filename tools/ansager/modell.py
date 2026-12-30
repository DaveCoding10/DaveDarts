"""Gibt dem Sprachmodell einen Eingang „dur“: Längenfaktor pro Laut (vor dem Aufrunden der Dauern). Aufruf: modell.py <ein.onnx> <aus.onnx>"""
import sys, onnx
from onnx import helper, TensorProto
src, dst = sys.argv[1], sys.argv[2]
m = onnx.load(src)
ceil = [n for n in m.graph.node if n.op_type == 'Ceil'][0]
x = ceil.input[0]
mul = helper.make_node('Mul', [x, 'dur'], ['dur_scaled'], name='DurScale')
ceil.input[0] = 'dur_scaled'
idx = list(m.graph.node).index(ceil)
m.graph.node.insert(idx, mul)
m.graph.input.append(helper.make_tensor_value_info('dur', TensorProto.FLOAT, [1, 1, 'T']))
m.graph.output.append(helper.make_tensor_value_info('w_ceil', TensorProto.FLOAT, None))
onnx.save(m, dst)
print('ok', dst)
