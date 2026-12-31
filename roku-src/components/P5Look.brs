' Cable 5.0.2 (Prism): how a card looks for its focus state. Pure function, shared by P5Item and the brs tests
' (tools/test/test_route.brs).
' cfoc: the app's mark on the content node (P5Content.foc, set only while the list really has the remote).
' ihf / listFoc: the firmware's itemHasFocus and rowListHasFocus / gridHasFocus (second layer: a card the list itself says
' is focused also lights up, but only while the list says it has the focus).
function p5Look(cfoc as Boolean, ihf as Boolean, listFoc as Boolean) as Object
    on = cfoc or (ihf and listFoc)
    if on then return {on: true, scale: 1.1, blend: "0xFFFFFFFF", border: "0xFF2E7EFF"}
    return {on: false, scale: 1.0, blend: "0xB8B8C4FF", border: "0xFF2E7EFF"}
end function
